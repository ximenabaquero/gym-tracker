import { describe, it, expect } from "vitest";
import { conEjercicioNuevo, alternarDescanso, prepararParaGuardar, hayCambiosSinGuardar } from "./rutinaEdicion.js";
import { rutinaVacia } from "../constants/plantillas.js";
import { DIAS, RUTINA_DEFAULT } from "../constants/rutina.js";
import { conDia, crearEjercicioRutina, diaDeRutina, rutinaDesdeMapa } from "./esquemaV2.js";

const nuevo = crearEjercicioRutina({ exerciseKey: "ej_n", name: "Nuevo" });
const vacia = () => rutinaDesdeMapa(rutinaVacia());
const dia = (r, d) => diaDeRutina(r, d);

describe("empezar de cero", () => {
  it("se puede añadir un ejercicio a cualquier día vacío", () => {
    for (const d of DIAS) {
      const r = conEjercicioNuevo(vacia(), d, nuevo);
      expect(dia(r, d).exercises).toEqual([nuevo]);
      expect(dia(r, d).label).toBe("Entreno 💪");
    }
  });

  it("respeta la etiqueta que ya se hubiera escrito y no muta la rutina", () => {
    const base = conDia(vacia(), "LUNES", (d) => ({ ...d, label: "Pierna" }));
    expect(dia(conEjercicioNuevo(base, "LUNES", nuevo), "LUNES").label).toBe("Pierna");
    expect(dia(base, "LUNES").exercises).toEqual([]);
  });
});

describe("alternarDescanso", () => {
  it("en un día vacío no mete la rutina de ejemplo", () => {
    const base = vacia();
    for (const d of DIAS) expect(alternarDescanso(base, d)).toBe(base);
  });

  it("marcar descanso y recuperar devuelve el día tal como estaba", () => {
    const base = conEjercicioNuevo(vacia(), "MARTES", nuevo);
    const descanso = alternarDescanso(base, "MARTES");
    expect(dia(descanso, "MARTES").exercises).toEqual([]);
    expect(alternarDescanso(descanso, "MARTES")).toEqual(base);
  });
});

describe("prepararParaGuardar", () => {
  it("ningún ejercicio se guarda sin clave ni id, y no se repiten", () => {
    const base = rutinaDesdeMapa(RUTINA_DEFAULT);
    const sin = { ...base, days: base.days.map((d) => ({ ...d, exercises: d.exercises.map(({ name }) => ({ name })) })) };
    const guardada = prepararParaGuardar(sin, "2026-07-14T18:00:00.000Z");
    for (const campo of ["exerciseKey", "id"]) {
      const ids = guardada.days.flatMap((d) => d.exercises.map((e) => e[campo]));
      expect(ids.length).toBeGreaterThan(0);
      expect(ids.every(Boolean)).toBe(true);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it("conserva las claves que ya había, renumera y quita los campos internos", () => {
    const base = conEjercicioNuevo(vacia(), "LUNES", nuevo);
    const guardada = prepararParaGuardar(alternarDescanso(conEjercicioNuevo(base, "MARTES", nuevo), "MARTES"), "2026-07-14T18:00:00.000Z");
    expect(dia(guardada, "LUNES").exercises[0].exerciseKey).toBe("ej_n");
    expect(dia(guardada, "MARTES")).not.toHaveProperty("_saved");
    expect(guardada).toMatchObject({ id: base.id, updatedAt: "2026-07-14T18:00:00.000Z" });
    const doble = conDia(guardada, "LUNES", (d) => ({ ...d, exercises: [crearEjercicioRutina({ name: "Z" }), ...d.exercises] }));
    expect(dia(prepararParaGuardar(doble), "LUNES").exercises.map((e) => e.order)).toEqual([0, 1]);
  });
});

describe("hayCambiosSinGuardar", () => {
  const base = conEjercicioNuevo(vacia(), "LUNES", nuevo);

  it("una copia sin tocar no son cambios", () => {
    expect(hayCambiosSinGuardar(base, structuredClone(base))).toBe(false);
    expect(hayCambiosSinGuardar(base, null)).toBe(false);
  });

  it("detecta añadir, borrar, editar y marcar descanso", () => {
    expect(hayCambiosSinGuardar(base, conEjercicioNuevo(base, "LUNES", { ...nuevo, exerciseKey: "ej_2" }))).toBe(true);
    expect(hayCambiosSinGuardar(base, vacia())).toBe(true);
    const editada = conDia(base, "LUNES", (d) => ({ ...d, exercises: [{ ...nuevo, targetSets: 4 }] }));
    expect(hayCambiosSinGuardar(base, editada)).toBe(true);
    expect(hayCambiosSinGuardar(base, alternarDescanso(base, "LUNES"))).toBe(true);
  });

  it("marcar descanso y deshacerlo no son cambios", () => {
    expect(hayCambiosSinGuardar(base, alternarDescanso(alternarDescanso(base, "LUNES"), "LUNES"))).toBe(false);
  });
});
