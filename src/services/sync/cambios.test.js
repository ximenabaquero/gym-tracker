import { describe, it, expect } from "vitest";
import * as almacen from "../../utils/almacen.js";
import { rutinaActiva } from "../../utils/esquemaV2.js";
import { ctxDe, estadoConPesos } from "../../utils/estado.testutil.js";
import { cambiosEntre, conCopiaEncima, conFechasCrecientes } from "./cambios.js";

const [W1, W2] = ["2026-06-29", "2026-07-06"];
const base = () => estadoConPesos({ [W1]: { ej_a: [60, 60] }, [W2]: { ej_a: [70, 70] } }, { hechas: true });
const ctx = (semana, ahora) => ctxDe(semana, "MARTES", { ahora });
const LUEGO = "2026-07-15T00:00:00.000Z", ANTES = "2026-07-01T00:00:00.000Z"; // la base es del 14
const serie = (e, semana, i = 0) => almacen.sesionDe(e, semana, "MARTES").exercises[0].sets[i];

describe("cambiosEntre", () => {
  it("de un peso sale solo su serie, y sin cambios no sale nada", () => {
    const e = base();
    const despues = almacen.conPeso(e, ctx(W1, LUEGO), "ej_a", 1, "65");
    expect(cambiosEntre(e, despues)).toEqual([{ entity: "set", id: serie(e, W1, 1).id }]);
    expect(cambiosEntre(e, e)).toEqual([]);
  });

  it("nota, borrado de semana, sesión nueva, rutina y meta", () => {
    const e = base();
    const id = (semana) => almacen.sesionDe(e, semana, "MARTES").id;
    expect(cambiosEntre(e, almacen.conNota(e, ctx(W2, LUEGO), "bien"))).toEqual([{ entity: "session", id: id(W2) }]);
    expect(cambiosEntre(e, almacen.sinSemana(e, W1, LUEGO))).toEqual([{ entity: "session", id: id(W1) }]);
    expect(cambiosEntre(e, almacen.conMetaSemanal(e, 5, W2, LUEGO))).toEqual([{ entity: "userSettings" }]);
    const nueva = almacen.conPeso(e, ctx("2026-07-13", LUEGO), "ej_a", 0, "80");
    expect(cambiosEntre(e, nueva).map((c) => c.entity)).toEqual(["set", "set"]); // todas sus series
    const rutina = { ...e, routines: [{ ...e.routines[0], name: "Otra" }] };
    expect(cambiosEntre(e, rutina)).toEqual([{ entity: "routine", id: e.routines[0].id }]);
  });
});

describe("conFechasCrecientes", () => {
  it("con el reloj en hora no toca nada", () => {
    const e = base();
    const despues = almacen.conPeso(e, ctx(W1, LUEGO), "ej_a", 0, "65");
    expect(conFechasCrecientes(e, despues)).toBe(despues);
  });

  it("con el reloj atrasado, la edición lleva una fecha posterior a la que sustituye", () => {
    const e = base();
    const r = conFechasCrecientes(e, almacen.conPeso(e, ctx(W1, ANTES), "ej_a", 0, "65"));
    expect(serie(r, W1)).toMatchObject({ weight: 65, updatedAt: "2026-07-14T18:00:00.001Z" });
    // Su ejercicio y su sesión no cambiaron por sí mismos: conservan su fecha, sin retroceder.
    expect(almacen.sesionDe(r, W1, "MARTES").updatedAt).toBe("2026-07-14T18:00:00.000Z");
    expect(almacen.sesionDe(r, W2, "MARTES")).toBe(almacen.sesionDe(e, W2, "MARTES"));
  });

  it("también en la meta semanal y en la rutina", () => {
    const e = { ...base() };
    e.userSettings = { ...e.userSettings, updatedAt: LUEGO };
    e.routines = [{ ...e.routines[0], updatedAt: LUEGO }];
    const cambiado = { ...almacen.conMetaSemanal(e, 5, W2, ANTES), routines: [{ ...e.routines[0], name: "Otra", updatedAt: ANTES }] };
    const r = conFechasCrecientes(e, cambiado);
    expect([r.userSettings.updatedAt, r.routines[0].updatedAt]).toEqual(Array(2).fill("2026-07-15T00:00:00.001Z"));
  });
});

describe("conCopiaEncima", () => {
  it("manda la copia en lo que trae, y conserva los entrenos que no trae", () => {
    const copia = base();
    let actual = almacen.sinSemana(copia, W1, LUEGO); // borrada después de hacer la copia
    actual = almacen.conPeso(actual, ctx(W2, LUEGO), "ej_a", 0, "999");
    actual = almacen.conPeso(actual, ctx("2026-07-13", LUEGO), "ej_a", 0, "80");
    const r = conCopiaEncima(actual, copia);
    expect(serie(r, W1).weight).toBe(60);
    expect(serie(r, W2).weight).toBe(70);
    expect(serie(r, "2026-07-13").weight).toBe(80);
    // Y con fechas que ganan a las del servidor.
    expect(serie(r, W2).updatedAt > LUEGO).toBe(true);
  });

  it("la rutina activa es la de la copia, aunque sea otra", () => {
    const [actual, copia] = [base(), base()]; // cada una con su rutina, de id distinto
    const r = conCopiaEncima(actual, copia);
    expect(rutinaActiva(r).id).toBe(copia.routines[0].id);
    expect(r.routines.filter((x) => x.isActive)).toHaveLength(1);
  });
});
