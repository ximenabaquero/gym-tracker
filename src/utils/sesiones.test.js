import { describe, it, expect } from "vitest";
import {
  materializarSesiones, metaEjercicio, docV3Vacio, volumenEstimadoLegado,
  sesionesDeSemana, setsDeSesion,
} from "./sesiones.js";

const W = "2026-07-13";      // lunes ISO
const WPREV = "2026-07-06";  // lunes anterior

const rutina = () => ({
  MARTES: {
    label: "Lower", color: "#f00",
    ejercicios: [
      { id: "ej_a", nombre: "Hip Thrust", series: 3, reps: 8 },
      { id: "ej_b", nombre: "Sentadilla", series: 2, reps: 10 },
    ],
  },
  JUEVES: {
    label: "Upper", color: "#00f",
    ejercicios: [{ id: "ej_c", nombre: "Press banca", series: 3, reps: 12 }],
  },
});

describe("docV3Vacio", () => {
  it("tiene la forma canónica vacía", () => {
    expect(docV3Vacio()).toEqual({ sesiones: [], series: [], diagnostico: { clavesNoReconocidas: [], conflictos: [] } });
  });
});

describe("materializarSesiones — determinismo", () => {
  const reg = {
    [`${W}_ej_a_0_check`]: true,
    [`${W}_ej_a_0_peso`]: "60",
    [`${W}_ej_a_1_peso`]: "50",
    [`${W}_ej_c_1_check`]: true,
    [`${W}_JUEVES_nota`]: "n",
  };

  it("dos materializaciones de los mismos datos son profundamente iguales (ids y orden)", () => {
    const a = materializarSesiones({ rutina: rutina(), registros: reg });
    const b = materializarSesiones({ rutina: rutina(), registros: reg });
    expect(a).toEqual(b);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it("es estable con previo (sin escrituras redundantes)", () => {
    const doc1 = materializarSesiones({ rutina: rutina(), registros: reg });
    const doc2 = materializarSesiones({ rutina: rutina(), registros: reg, previo: doc1 });
    expect(JSON.stringify(doc2)).toBe(JSON.stringify(doc1));
  });

  it("ids deterministas con el formato esperado", () => {
    const r = materializarSesiones({ rutina: rutina(), registros: { [`${W}_ej_a_0_check`]: true } });
    expect(r.series[0].id).toBe(`set_legacy_${W}_ej_a_0`);
    expect(r.sesiones[0].id).toBe(`ses_legacy_${W}_MARTES`);
  });

  it("el id de la serie es estable al cambiar un peso", () => {
    const r1 = materializarSesiones({ rutina: rutina(), registros: { [`${W}_ej_a_0_check`]: true } });
    const r2 = materializarSesiones({
      rutina: rutina(),
      registros: { [`${W}_ej_a_0_check`]: true, [`${W}_ej_a_0_peso`]: "70" },
    });
    expect(r2.series[0].id).toBe(r1.series[0].id);
    expect(r2.series[0].weightKg).toBe(70);
  });
});

describe("materializarSesiones — campos del WorkoutSet", () => {
  it("reps null, repsSource null y targetRepsSnapshot = objetivo de la rutina", () => {
    const r = materializarSesiones({ rutina: rutina(), registros: { [`${W}_ej_a_0_check`]: true } });
    expect(r.series[0]).toMatchObject({
      routineExerciseId: "ej_a", exerciseNameSnapshot: "Hip Thrust", setNumber: 0,
      reps: null, repsSource: null, targetRepsSnapshot: 8, rir: null, type: "working",
      completed: true, completedAt: null, orphaned: false, legacy: true,
    });
  });

  it("peso sin check => completed:false (se materializa); check sin peso => completed:true, weightKg:null", () => {
    const r = materializarSesiones({
      rutina: rutina(),
      registros: { [`${W}_ej_a_0_peso`]: "50", [`${W}_ej_a_1_check`]: true },
    });
    const s0 = r.series.find((s) => s.setNumber === 0);
    const s1 = r.series.find((s) => s.setNumber === 1);
    expect(s0).toMatchObject({ completed: false, weightKg: 50 });
    expect(s1).toMatchObject({ completed: true, weightKg: null });
    expect(r.diagnostico.incompletas).toBe(1);
  });
});

describe("materializarSesiones — snapshots históricos (previo)", () => {
  it("renombrar no altera el snapshot de sesiones anteriores", () => {
    const reg = { [`${W}_ej_a_0_check`]: true };
    const primero = materializarSesiones({ rutina: rutina(), registros: reg });
    const renombrada = rutina();
    renombrada.MARTES.ejercicios[0].nombre = "Hip Thrust con barra";
    const segundo = materializarSesiones({ rutina: renombrada, registros: reg, previo: primero });
    expect(segundo.series[0].exerciseNameSnapshot).toBe("Hip Thrust"); // congelado
    expect(segundo.series[0].routineExerciseId).toBe("ej_a");
  });

  it("mover un ejercicio de día no mueve retroactivamente sus sets", () => {
    const reg = { [`${W}_ej_a_0_check`]: true };
    const primero = materializarSesiones({ rutina: rutina(), registros: reg });
    expect(primero.sesiones[0].routineDayId).toBe("MARTES");

    const movida = rutina();
    const ej = movida.MARTES.ejercicios.shift(); // saca ej_a de MARTES
    movida.JUEVES.ejercicios.push(ej);           // lo mete en JUEVES
    const segundo = materializarSesiones({ rutina: movida, registros: reg, previo: primero });

    const set = segundo.series.find((s) => s.routineExerciseId === "ej_a");
    expect(set.sessionId).toBe(`ses_legacy_${W}_MARTES`); // se queda en MARTES
    const ses = segundo.sesiones.find((s) => s.id === set.sessionId);
    expect(ses.routineDayId).toBe("MARTES");
  });

  it("renombrar: la semana previa conserva el snapshot y la semana nueva usa el nombre nuevo", () => {
    const primero = materializarSesiones({ rutina: rutina(), registros: { [`${WPREV}_ej_a_0_check`]: true } });
    const renombrada = rutina();
    renombrada.MARTES.ejercicios[0].nombre = "Nuevo nombre";
    const segundo = materializarSesiones({
      rutina: renombrada,
      registros: { [`${WPREV}_ej_a_0_check`]: true, [`${W}_ej_a_0_check`]: true }, // registro nuevo
      previo: primero,
    });
    const viejo = segundo.series.find((s) => s.id === `set_legacy_${WPREV}_ej_a_0`);
    const nuevo = segundo.series.find((s) => s.id === `set_legacy_${W}_ej_a_0`);
    expect(viejo.exerciseNameSnapshot).toBe("Hip Thrust");   // congelado
    expect(nuevo.exerciseNameSnapshot).toBe("Nuevo nombre"); // nombre nuevo
  });

  it("mover: la sesión previa conserva el día y la semana nueva usa el día nuevo", () => {
    const primero = materializarSesiones({ rutina: rutina(), registros: { [`${WPREV}_ej_a_0_check`]: true } });
    const movida = rutina();
    const ej = movida.MARTES.ejercicios.shift();
    movida.JUEVES.ejercicios.push(ej);
    const segundo = materializarSesiones({
      rutina: movida,
      registros: { [`${WPREV}_ej_a_0_check`]: true, [`${W}_ej_a_0_check`]: true }, // registro nuevo
      previo: primero,
    });
    const viejo = segundo.series.find((s) => s.id === `set_legacy_${WPREV}_ej_a_0`);
    const nuevo = segundo.series.find((s) => s.id === `set_legacy_${W}_ej_a_0`);
    expect(viejo.sessionId).toBe(`ses_legacy_${WPREV}_MARTES`); // se queda en MARTES
    expect(nuevo.sessionId).toBe(`ses_legacy_${W}_JUEVES`);     // semana nueva usa JUEVES
  });
});

describe("materializarSesiones — huérfanos", () => {
  it("un ejercicio borrado aparece como sesión _orphan con orphaned:true", () => {
    const r = materializarSesiones({
      rutina: rutina(),
      registros: { [`${W}_ej_zzz_0_check`]: true, [`${W}_ej_zzz_0_peso`]: "40" },
    });
    const ses = r.sesiones.find((s) => s.routineDayId === null);
    expect(ses).toMatchObject({ id: `ses_legacy_${W}_orphan`, routineDayLabel: "Ejercicios eliminados", legacy: true });
    const set = r.series.find((s) => s.routineExerciseId === "ej_zzz");
    expect(set).toMatchObject({ orphaned: true, completed: true, weightKg: 40, exerciseNameSnapshot: "" });
    expect(r.diagnostico.orfanadas).toBe(1);
  });

  it("conserva el snapshot del nombre del huérfano desde previo", () => {
    const previo = {
      sesiones: [{ id: `ses_legacy_${W}_orphan`, routineDayId: null, routineDayLabel: "Ejercicios eliminados", weekKey: W }],
      series: [{ id: `set_legacy_${W}_ej_zzz_0`, sessionId: `ses_legacy_${W}_orphan`, routineExerciseId: "ej_zzz", exerciseNameSnapshot: "Curl viejo", targetRepsSnapshot: 12 }],
    };
    const r = materializarSesiones({ rutina: rutina(), registros: { [`${W}_ej_zzz_0_check`]: true }, previo });
    expect(r.series[0].exerciseNameSnapshot).toBe("Curl viejo");
  });
});

describe("materializarSesiones — notas", () => {
  it("una nota sin series crea la sesión con notes", () => {
    const r = materializarSesiones({ rutina: rutina(), registros: { [`${W}_MARTES_nota`]: "buena" } });
    expect(r.sesiones).toHaveLength(1);
    expect(r.sesiones[0]).toMatchObject({ routineDayId: "MARTES", notes: "buena" });
    expect(r.series).toHaveLength(0);
  });
});

describe("materializarSesiones — conflictos de id", () => {
  const rutinaDup = () => {
    const r = rutina();
    r.JUEVES.ejercicios.push({ id: "ej_a", nombre: "Hip Thrust dup", series: 3, reps: 8 });
    return r;
  };

  it("registra el conflicto y marca el set; usa el primer día en orden DIAS", () => {
    const r = materializarSesiones({ rutina: rutinaDup(), registros: { [`${W}_ej_a_0_check`]: true } });
    expect(r.diagnostico.conflictos).toEqual([{ ejId: "ej_a", dias: ["MARTES", "JUEVES"] }]);
    expect(r.series[0].conflicto).toBe(true);
    expect(r.series[0].sessionId).toBe(`ses_legacy_${W}_MARTES`);
  });

  it("reutiliza la asociación de previo si existe", () => {
    const previo = {
      sesiones: [{ id: `ses_legacy_${W}_JUEVES`, routineDayId: "JUEVES", routineDayLabel: "Upper", weekKey: W }],
      series: [{ id: `set_legacy_${W}_ej_a_0`, sessionId: `ses_legacy_${W}_JUEVES`, routineExerciseId: "ej_a", exerciseNameSnapshot: "x", targetRepsSnapshot: 8 }],
    };
    const r = materializarSesiones({ rutina: rutinaDup(), registros: { [`${W}_ej_a_0_check`]: true }, previo });
    expect(r.series[0].sessionId).toBe(`ses_legacy_${W}_JUEVES`);
  });
});

describe("materializarSesiones — orden y diagnóstico", () => {
  it("ordena sesiones por semana y día, series por sesión/ejId/setNumber", () => {
    const r = materializarSesiones({
      rutina: rutina(),
      registros: {
        [`${W}_ej_c_0_check`]: true,      // JUEVES W
        [`${W}_ej_a_0_check`]: true,      // MARTES W
        [`${WPREV}_ej_a_0_check`]: true,  // MARTES WPREV
      },
    });
    expect(r.sesiones.map((s) => `${s.weekKey}/${s.routineDayId}`)).toEqual([
      `${WPREV}/MARTES`, `${W}/MARTES`, `${W}/JUEVES`,
    ]);
  });

  it("ordena las series dentro de la sesión por ejId y setNumber", () => {
    const r = materializarSesiones({
      rutina: rutina(),
      registros: {
        [`${W}_ej_b_0_check`]: true,
        [`${W}_ej_a_1_check`]: true,
        [`${W}_ej_a_0_check`]: true,
      },
    });
    expect(r.series.map((s) => `${s.routineExerciseId}:${s.setNumber}`)).toEqual(["ej_a:0", "ej_a:1", "ej_b:0"]);
  });

  it("las claves ilegibles van a diagnostico.clavesNoReconocidas y no se pierden", () => {
    const r = materializarSesiones({
      rutina: rutina(),
      registros: { "basura sin formato": "x", "2026-07-13_ej_a_0_raro": "y" },
    });
    expect(r.series).toHaveLength(0);
    expect(r.diagnostico.clavesNoReconocidas).toEqual([
      { clave: "2026-07-13_ej_a_0_raro", valor: "y" },
      { clave: "basura sin formato", valor: "x" },
    ]);
  });
});

describe("volumenEstimadoLegado", () => {
  it("usa targetRepsSnapshot solo en series completadas con peso", () => {
    const r = materializarSesiones({
      rutina: rutina(),
      registros: {
        [`${W}_ej_a_0_check`]: true, [`${W}_ej_a_0_peso`]: "60", // 60 × 8 = 480
        [`${W}_ej_a_1_peso`]: "50",                               // peso sin check: no cuenta
      },
    });
    expect(volumenEstimadoLegado(r.series)).toBe(480);
  });
});

describe("metaEjercicio", () => {
  it("deriva defaults de series/reps cuando faltan los campos nuevos", () => {
    expect(metaEjercicio({ series: 3, reps: 8 })).toEqual({
      targetSets: 3, repMin: 8, repMax: 8, restSeconds: 90, incrementKg: 2.5,
    });
  });
  it("respeta los valores explícitos si existen", () => {
    expect(metaEjercicio({ series: 3, reps: 8, targetSets: 5, repMin: 6, repMax: 10, restSeconds: 120, incrementKg: 5 }))
      .toEqual({ targetSets: 5, repMin: 6, repMax: 10, restSeconds: 120, incrementKg: 5 });
  });
});

describe("selectores", () => {
  const data = materializarSesiones({
    rutina: rutina(),
    registros: { [`${W}_ej_a_0_check`]: true, [`${W}_ej_c_0_check`]: true },
  });
  it("sesionesDeSemana filtra por weekKey", () => {
    expect(sesionesDeSemana(data, W)).toHaveLength(2);
    expect(sesionesDeSemana(data, "2000-01-03")).toHaveLength(0);
  });
  it("setsDeSesion devuelve las series de una sesión", () => {
    const ses = sesionesDeSemana(data, W).find((s) => s.routineDayId === "MARTES");
    const sets = setsDeSesion(data, ses.id);
    expect(sets).toHaveLength(1);
    expect(sets[0].routineExerciseId).toBe("ej_a");
  });
});
