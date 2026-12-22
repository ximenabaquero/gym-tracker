import { describe, it, expect } from "vitest";
import * as XLSX from "xlsx";
import { parseArchivoRutina, rutinaACSV } from "./rutinaIO.js";
import { rutinaDe } from "./estado.testutil.js";
import { diaDeRutina, conDia } from "./esquemaV2.js";
import { RUTINA_DEFAULT } from "../constants/rutina.js";

const rutina = rutinaDe(RUTINA_DEFAULT);
// Sin el `id` de fila, que es nuevo si no hay rutina previa: lo que une el historial es la clave.
const ejercicios = (r) => r.days.flatMap((d) => d.exercises.map(({ id: _id, ...e }) => ({ dia: d.weekday, ...e })));
const del = (r, dia) => diaDeRutina(r, dia).exercises;
const importar = async (csv, actual) =>
  (await parseArchivoRutina(new File([csv], "rutina.csv"), { rutinaActual: actual })).rutina;
const CABECERA = "dia,ejercicio,series,reps";

describe("exportar y volver a importar", () => {
  it("en CSV conserva clave y vínculo al catálogo, aunque no haya rutina previa", async () => {
    expect(ejercicios(await importar(rutinaACSV(rutina)))).toEqual(ejercicios(rutina));
  });

  it("en Excel también, aunque se coma los ceros de catalogoId", async () => {
    const hoja = XLSX.read(rutinaACSV(rutina), { type: "string" }); // "0043" pasa a ser 43
    const xlsx = XLSX.write(hoja, { type: "array", bookType: "xlsx" });
    const { rutina: vuelta } = await parseArchivoRutina(new File([xlsx], "rutina.xlsx"));
    expect(ejercicios(vuelta)).toEqual(ejercicios(rutina));
  });

  it("renombrar y mover de día en el archivo no pierde la clave", async () => {
    const [a] = del(rutina, "MARTES");
    const csv = rutinaACSV(rutina).replace(`MARTES,Lower A 🍑,#FF6B9D,${a.name}`, "LUNES,Glúteo,#FF6B9D,Hip Thrust pesado");
    const r = await importar(csv, rutina);
    expect(del(r, "LUNES")[0]).toMatchObject({ exerciseKey: a.exerciseKey, name: "Hip Thrust pesado" });
  });

  it("una fila duplicada en el archivo recibe una clave propia", async () => {
    const csv = `${CABECERA},id\nLunes,Remo,3,10,ej_x\nLunes,Remo pesado,3,6,ej_x`;
    const [a, b] = del(await importar(csv), "LUNES");
    expect(a.exerciseKey).toBe("ej_x");
    expect(b.exerciseKey).toMatch(/^ej_/);
    expect(b.exerciseKey).not.toBe("ej_x");
  });
});

describe("archivos sin columna id", () => {
  it("reconoce por nombre los ejercicios que ya existían", async () => {
    const csv = [CABECERA, ...ejercicios(rutina).map((e) => `${e.dia},${e.name},${e.targetSets},${e.targetReps}`)].join("\n");
    const r = await importar(csv, rutina);
    expect(ejercicios(r).map((e) => e.exerciseKey)).toEqual(ejercicios(rutina).map((e) => e.exerciseKey));
    expect(ejercicios(r).map((e) => e.libraryId)).toEqual(ejercicios(rutina).map((e) => e.libraryId));
  });

  it("con el mismo nombre en dos días, cada uno conserva el suyo aunque se añada un tercero antes", async () => {
    const id = (d) => del(rutina, d).find((e) => e.name === "Elevaciones laterales").exerciseKey;
    const csv = `${CABECERA}\nLunes,Elevaciones laterales,3,15\nJueves,elevaciones laterales,3,15\nViernes,Elevaciones laterales,3,15`;
    const r = await importar(csv, rutina);
    expect(del(r, "JUEVES")[0].exerciseKey).toBe(id("JUEVES"));
    expect(del(r, "VIERNES")[0].exerciseKey).toBe(id("VIERNES"));
    expect([id("JUEVES"), id("VIERNES")]).not.toContain(del(r, "LUNES")[0].exerciseKey);
  });

  it("no acepta como id los de una columna ajena", async () => {
    const r = await importar(`id,${CABECERA}\n1,Lunes,Remo,3,10\n2,Lunes,Press,3,10`);
    for (const e of del(r, "LUNES")) expect(e.exerciseKey).toMatch(/^ej_/);
  });
});

describe("lo que no viaja en el archivo", () => {
  it("se conserva de la rutina actual: ids, descanso, incremento y superserie", async () => {
    const propia = conDia(rutina, "MARTES", (d) => ({
      ...d, exercises: d.exercises.map((e, i) => (i ? e : { ...e, restSeconds: 120, weightStep: 5, supersetGroupId: "s1" })),
    }));
    const r = await importar(rutinaACSV(propia), propia);
    expect(r).toEqual(propia);
  });
});
