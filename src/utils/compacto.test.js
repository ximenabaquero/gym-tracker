import { describe, it, expect } from "vitest";
import { comprimirDoc, expandirDoc, leerDoc, esCompacto, VERSION_FORMATO } from "./compacto.js";
import { materializarSesiones, docV3Vacio } from "./sesiones.js";
import { claveRegistro, claveNota } from "./registros.js";
import { DIAS } from "../constants/rutina.js";

// --- Datos con la forma real que produce el materializador ---
function escenario({ semanas = 3, ejercicios = 3, series = 4 } = {}) {
  const rutina = {};
  let n = 0;
  DIAS.forEach((d, i) => {
    rutina[d] = {
      label: `Día ${i}`,
      color: "#FF6B9D",
      ejercicios: i === 0 || i === 2 ? [] : Array.from({ length: ejercicios }, (_, j) => ({
        id: `ej_${n++}`, nombre: `Ejercicio con nombre largo ${j}`, series, reps: 10,
      })),
    };
  });
  const registros = {};
  const semanasKeys = [];
  for (let w = 0; w < semanas; w++) {
    const wk = `2026-0${(w % 9) + 1}-0${(w % 8) + 1}`;
    semanasKeys.push(wk);
    DIAS.forEach((d) => rutina[d].ejercicios.forEach((e) => {
      for (let s = 0; s < series; s++) {
        registros[claveRegistro(wk, e.id, s, "check")] = true;
        registros[claveRegistro(wk, e.id, s, "peso")] = String(40 + s * 2.5);
      }
    }));
    registros[claveNota(wk, "MARTES")] = `nota de la semana ${w}`;
  }
  return { rutina, registros, semanasKeys };
}

const doc = materializarSesiones(escenario());

describe("ida y vuelta", () => {
  it("expandir(comprimir(doc)) devuelve EXACTAMENTE el mismo documento", () => {
    expect(expandirDoc(comprimirDoc(doc))).toEqual(doc);
  });

  it("y también byte a byte al serializar (el orden de campos se conserva)", () => {
    expect(JSON.stringify(expandirDoc(comprimirDoc(doc)))).toBe(JSON.stringify(doc));
  });

  it("sobrevive a pasar por JSON, que es como se guarda de verdad", () => {
    const guardado = JSON.stringify(comprimirDoc(doc));
    expect(expandirDoc(JSON.parse(guardado))).toEqual(doc);
  });

  it("es idempotente: comprimir dos veces da el mismo resultado", () => {
    expect(JSON.stringify(comprimirDoc(doc))).toBe(JSON.stringify(comprimirDoc(doc)));
  });

  it("aguanta el documento vacío", () => {
    const vacio = docV3Vacio();
    expect(expandirDoc(comprimirDoc(vacio))).toEqual(vacio);
  });

  it("aguanta un documento con sesiones pero sin series (solo notas)", () => {
    const soloNotas = materializarSesiones({
      rutina: { MARTES: { label: "Lower", color: "#f00", ejercicios: [] } },
      registros: { [claveNota("2026-07-13", "MARTES")]: "solo una nota" },
    });
    expect(soloNotas.series).toHaveLength(0);
    expect(soloNotas.sesiones.length).toBeGreaterThan(0);
    expect(expandirDoc(comprimirDoc(soloNotas))).toEqual(soloNotas);
  });
});

describe("ocupa mucho menos", () => {
  it("reduce el tamaño a menos de la mitad", () => {
    const antes = JSON.stringify(doc).length;
    const despues = JSON.stringify(comprimirDoc(doc)).length;
    expect(despues).toBeLessThan(antes * 0.5);
  });

  it("no repite el nombre del ejercicio en cada serie", () => {
    const c = comprimirDoc(doc);
    const apariciones = JSON.stringify(c).split("Ejercicio con nombre largo 0").length - 1;
    expect(apariciones).toBe(1); // una sola vez, en el diccionario
    expect(doc.series.filter((s) => s.exerciseNameSnapshot === "Ejercicio con nombre largo 0").length)
      .toBeGreaterThan(1); // pero en el original estaba muchas veces
  });

  it("omite el id cuando es el canónico y lo guarda cuando no", () => {
    const c = comprimirDoc(doc);
    expect(c.set.every((s) => !("i" in s))).toBe(true); // todos canónicos

    const raro = JSON.parse(JSON.stringify(doc));
    raro.series[0].id = "set_a_mano_12345";
    const c2 = comprimirDoc(raro);
    expect(c2.set[0].i).toBe("set_a_mano_12345");
    expect(expandirDoc(c2)).toEqual(raro);
  });
});

describe("casos que no se pueden perder", () => {
  it("conserva campos que esta versión no conoce (compatibilidad hacia delante)", () => {
    const futuro = JSON.parse(JSON.stringify(doc));
    futuro.series[0].campoDelFuturo = { anidado: [1, 2, 3] };
    futuro.series[1].otroCampo = "texto";
    expect(expandirDoc(comprimirDoc(futuro))).toEqual(futuro);
  });

  it("conserva `conflicto`, que solo aparece en algunas series", () => {
    const conConflicto = JSON.parse(JSON.stringify(doc));
    conConflicto.series[0].conflicto = true;
    const ida = expandirDoc(comprimirDoc(conConflicto));
    expect(ida.series[0].conflicto).toBe(true);
    expect("conflicto" in ida.series[1]).toBe(false);
    expect(ida).toEqual(conConflicto);
  });

  it("distingue un ejercicio llamado literalmente \"null\" del valor nulo", () => {
    const truco = JSON.parse(JSON.stringify(doc));
    truco.series[0].exerciseNameSnapshot = "null";
    truco.series[1].exerciseNameSnapshot = null;
    const ida = expandirDoc(comprimirDoc(truco));
    expect(ida.series[0].exerciseNameSnapshot).toBe("null");
    expect(ida.series[1].exerciseNameSnapshot).toBe(null);
  });

  it("conserva valores que coinciden con el default pero son explícitos", () => {
    const d = JSON.parse(JSON.stringify(doc));
    d.series[0].weightKg = 0;      // 0 no es null: no se debe omitir
    d.series[1].completed = false; // sí es el default
    d.series[2].reps = 0;
    const ida = expandirDoc(comprimirDoc(d));
    expect(ida.series[0].weightKg).toBe(0);
    expect(ida.series[1].completed).toBe(false);
    expect(ida.series[2].reps).toBe(0);
    expect(ida).toEqual(d);
  });

  it("conserva series huérfanas y no completadas", () => {
    const d = JSON.parse(JSON.stringify(doc));
    d.series[0].orphaned = true;
    d.series[0].completed = false;
    d.series[1].legacy = false;
    expect(expandirDoc(comprimirDoc(d))).toEqual(d);
  });
});

describe("lectura tolerante al formato", () => {
  it("esCompacto reconoce el formato nuevo y solo ese", () => {
    expect(esCompacto(comprimirDoc(doc))).toBe(true);
    expect(esCompacto(doc)).toBe(false);
    expect(esCompacto(null)).toBe(false);
    expect(esCompacto({ v: 99 })).toBe(false);
    expect(comprimirDoc(doc).v).toBe(VERSION_FORMATO);
  });

  it("leerDoc acepta el formato viejo tal cual (documentos ya guardados)", () => {
    expect(leerDoc(doc)).toEqual(doc);
    expect(leerDoc(comprimirDoc(doc))).toEqual(doc);
  });
});
