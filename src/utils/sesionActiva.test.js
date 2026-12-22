import { describe, it, expect } from "vitest";
import * as almacen from "./almacen.js";
import { conRutinaActiva, prepararParaGuardar, conEjercicioNuevo } from "./rutinaEdicion.js";
import { rutinaActiva, conDia, crearEjercicioRutina, normalizarEstado } from "./esquemaV2.js";
import { cerrarSesionesPasadas, jornadaEnCurso } from "./sesionActiva.js";
import { estadoDe, ctxDe } from "./estado.testutil.js";
import { addDiasKey } from "./fecha.js";

const W = "2026-07-13";
const LUNES = ctxDe(W, "LUNES");
const MARTES = ctxDe(W, "MARTES");
const LUEGO = "2026-07-14T19:00:00.000Z";
const ejs = (...xs) => xs.map(([id, series]) => ({ id, nombre: id, series, reps: 10 }));
const inicial = () => estadoDe({
  LUNES: { label: "A", color: "#111111", ejercicios: ejs(["ej_l", 2]) },
  MARTES: { label: "B", color: "#222222", ejercicios: ejs(["ej_a", 2], ["ej_b", 2]) },
});

// Guarda la rutina editada un martes, como hace el botón de la pestaña Rutina.
const editar = (e, dia, cambiar) => conRutinaActiva(
  e, prepararParaGuardar(conDia(rutinaActiva(e), dia, cambiar), LUEGO), MARTES.fechaHoy, LUEGO);
const conSeries = (clave, n) => (d) => ({ ...d, exercises: d.exercises.map((x) => (x.exerciseKey === clave ? { ...x, targetSets: n } : x)) });
const sin = (clave) => (d) => ({ ...d, exercises: d.exercises.filter((x) => x.exerciseKey !== clave) });
const dia = (e, d) => almacen.vistaDeDia(e, W, d);
const claves = (e, d = "MARTES") => dia(e, d).exercises.map((x) => x.exerciseKey);

describe("las sesiones de días anteriores no siguen a la rutina", () => {
  const conLunes = () => almacen.conEjercicioCompleto(inicial(), LUNES, "ej_l");

  it("ni al añadir series, ni al quitar o renombrar ejercicios, ni al cambiar el día entero", () => {
    const e = conLunes();
    const antes = structuredClone(almacen.sesionDe(e, W, "LUNES"));
    for (const cambio of [
      conSeries("ej_l", 5), sin("ej_l"),
      (d) => ({ ...d, label: "Otro", color: "#fff000", exercises: d.exercises.map((x) => ({ ...x, name: "Nuevo", targetReps: 3 })) }),
    ]) {
      const despues = editar(e, "LUNES", cambio);
      expect(almacen.sesionDe(despues, W, "LUNES")).toEqual(antes);
      expect(almacen.diaCompletado(dia(despues, "LUNES"))).toBe(true);
      expect(dia(despues, "LUNES")).toMatchObject({ label: "A", color: "#111111" });
    }
  });

  it("la usuaria sí puede corregirlas a mano, y quedan con las series de entonces", () => {
    const e = editar(conLunes(), "LUNES", conSeries("ej_l", 5));
    const corregido = almacen.conPeso(e, { ...LUNES, fechaHoy: MARTES.fechaHoy, enVivo: false }, "ej_l", 0, "42,5");
    expect(dia(corregido, "LUNES").exercises[0].sets.map((s) => s.weight)).toEqual([42.5, null]);
    expect(dia(corregido, "LUNES").sesion.status).toBe("completed");
  });
});

describe("la sesión de hoy sí la sigue, sin perder lo hecho", () => {
  const enCurso = () => almacen.conPeso(almacen.conSeriesMarcadasHasta(inicial(), MARTES, "ej_a", 1), MARTES, "ej_a", 1, "50");

  it("añade series y ejercicios nuevos", () => {
    let e = editar(enCurso(), "MARTES", conSeries("ej_a", 3));
    expect(dia(e, "MARTES").exercises[0].sets.map((s) => s.completed)).toEqual([true, true, false]);
    const nuevo = crearEjercicioRutina({ exerciseKey: "ej_n", name: "Nuevo" });
    e = conRutinaActiva(e, prepararParaGuardar(conEjercicioNuevo(rutinaActiva(e), "MARTES", nuevo), LUEGO), MARTES.fechaHoy, LUEGO);
    expect(claves(e)).toEqual(["ej_a", "ej_b", "ej_n"]);
  });

  it("quita lo pendiente, pero conserva las series y ejercicios que ya tenían datos", () => {
    let e = editar(enCurso(), "MARTES", conSeries("ej_a", 1));
    expect(dia(e, "MARTES").exercises[0].sets.map((s) => s.weight)).toEqual([null, 50]);
    e = editar(enCurso(), "MARTES", sin("ej_b"));
    expect(claves(e)).toEqual(["ej_a"]);
    e = editar(enCurso(), "MARTES", sin("ej_a"));
    expect(claves(e)).toEqual(["ej_b", "ej_a"]);
  });

  it("quitar una serie y volver a ponerla la recupera", () => {
    const quitada = editar(enCurso(), "MARTES", conSeries("ej_b", 1));
    expect(dia(quitada, "MARTES").exercises[1].sets).toHaveLength(1);
    expect(dia(editar(quitada, "MARTES", conSeries("ej_b", 2)), "MARTES").exercises[1].sets).toHaveLength(2);
  });

  it("el estado se recalcula: con una serie más deja de estar completada, y al revés", () => {
    const completo = almacen.conEjercicioCompleto(almacen.conEjercicioCompleto(inicial(), MARTES, "ej_a"), MARTES, "ej_b");
    expect(dia(completo, "MARTES").sesion.status).toBe("completed");
    expect(dia(editar(completo, "MARTES", conSeries("ej_a", 3)), "MARTES").sesion).toMatchObject({ status: "in_progress", completedAt: null });
    const casi = almacen.conEjercicioCompleto(inicial(), MARTES, "ej_a");
    expect(dia(editar(casi, "MARTES", sin("ej_b")), "MARTES").sesion.status).toBe("completed");
  });

  it("guardar sin cambios no toca ninguna sesión", () => {
    const e = enCurso();
    expect(editar(e, "MARTES", (d) => d).sessions).toBe(e.sessions);
  });

  it("un ejercicio movido a otro día deja en este lo que ya se hizo", () => {
    const e = enCurso();
    const [a] = rutinaActiva(e).days[1].exercises;
    const movida = conDia(conDia(rutinaActiva(e), "MARTES", sin("ej_a")), "JUEVES", (d) => ({ ...d, exercises: [a] }));
    const r = conRutinaActiva(e, prepararParaGuardar(movida, LUEGO), MARTES.fechaHoy, LUEGO);
    expect(claves(r)).toContain("ej_a");
    expect(dia(r, "JUEVES").exercises[0].sets.every((s) => !s.completed)).toBe(true);
  });
});

describe("cambio de día", () => {
  it("lo que quedó a medias pasa a abandonada; lo completado no cambia", () => {
    let e = almacen.conEjercicioCompleto(inicial(), LUNES, "ej_l");
    e = almacen.conSeriesMarcadasHasta(e, MARTES, "ej_a", 0);
    const r = cerrarSesionesPasadas(e, "2026-07-15", LUEGO);
    expect(r.sessions.map((s) => s.status)).toEqual(["completed", "abandoned"]);
    expect(cerrarSesionesPasadas(r, "2026-07-15", LUEGO)).toBe(r);
    expect(cerrarSesionesPasadas(e, MARTES.fechaHoy, LUEGO)).toBe(e); // hoy aún no
  });

  it("al recargar pasada la medianoche se sigue en el mismo entreno durante una hora", () => {
    const noche = new Date(2026, 6, 14, 23, 50);
    const e = almacen.conSeriesMarcadasHasta(inicial(), { ...MARTES, ahora: noche.toISOString() }, "ej_a", 0);
    expect(jornadaEnCurso(e, new Date(2026, 6, 15, 0, 20))).toEqual({ semana: W, dia: "MARTES" });
    expect(jornadaEnCurso(e, new Date(2026, 6, 15, 1, 0))).toBe(null);
    expect(jornadaEnCurso(inicial(), noche)).toBe(null);
  });

  it("completar después de medianoche conserva la fecha y la semana del entreno", () => {
    const domingo = ctxDe(W, "DOMINGO", { ahora: new Date(2026, 6, 20, 0, 15).toISOString() });
    const e = almacen.conEjercicioCompleto(
      estadoDe({ DOMINGO: { label: "D", color: "#fff", ejercicios: ejs(["ej_d", 1]) } }), domingo, "ej_d");
    expect(e.sessions[0]).toMatchObject({ workoutDate: "2026-07-19", weekKey: W, status: "completed" });
    expect(almacen.vistaDeDia(e, addDiasKey(W, 7), "DOMINGO").sesion).toBe(null);
  });
});

describe("contrato", () => {
  it("lo que escribe la app ya cumple el esquema: normalizarlo no cambia nada", () => {
    let e = almacen.conRir(almacen.conSeriesMarcadasHasta(inicial(), MARTES, "ej_a", 1), MARTES, "ej_a", 0, "0");
    e = editar(almacen.conNota(e, MARTES, "x"), "MARTES", conSeries("ej_b", 4));
    expect(normalizarEstado(JSON.parse(JSON.stringify(e)))).toEqual(e);
  });
});
