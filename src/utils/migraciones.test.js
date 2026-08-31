import { describe, it, expect } from "vitest";
import {
  migrarV1aV2, migrarV2aV3, correrMigraciones,
  SCHEMA_VERSION, CLAVE_VERSION, CLAVE_BACKUP_V1, CLAVE_BACKUP_V2,
  CLAVE_DATOS_V3, CLAVE_ERROR_MIGRACION,
} from "./migraciones.js";
import { leerDoc, esCompacto, comprimirDoc } from "./compacto.js";

// Rutina v1 mínima (sin ids salvo donde se indique)
const rutinaV1 = () => ({
  MARTES: {
    label: "Lower",
    color: "#f00",
    ejercicios: [
      { nombre: "Hip Thrust con barra", series: 4, reps: 8 },
      { nombre: "Peso_muerto raro", series: 3, reps: 10 }, // nombre con `_`
    ],
  },
  JUEVES: {
    label: "Upper",
    color: "#00f",
    ejercicios: [
      { id: "ej_fijo1", nombre: "Press banca", series: 3, reps: 12 },
      { nombre: "Press banca", series: 3, reps: 12 }, // duplicado de nombre
    ],
  },
});

function storageFalso(inicial = {}) {
  const m = new Map(Object.entries(inicial));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    _dump: () => Object.fromEntries(m),
  };
}

describe("migrarV1aV2 (pura)", () => {
  it("hace backfill de ids y reescribe claves nombre→id", () => {
    const r = migrarV1aV2({
      rutina: rutinaV1(),
      registros: {
        "2026-07-13_MARTES_Hip Thrust con barra_0_check": true,
        "2026-07-13_MARTES_Hip Thrust con barra_0_peso": "60",
      },
    });
    const ej = r.rutina.MARTES.ejercicios[0];
    expect(ej.id).toBeTruthy();
    expect(r.registros[`2026-07-13_${ej.id}_0_check`]).toBe(true);
    expect(r.registros[`2026-07-13_${ej.id}_0_peso`]).toBe("60");
    expect(r.huerfanas).toEqual([]);
  });

  it("conserva el id existente", () => {
    const r = migrarV1aV2({
      rutina: rutinaV1(),
      registros: { "2026-07-13_JUEVES_Press banca_1_peso": "40" },
    });
    expect(r.rutina.JUEVES.ejercicios[0].id).toBe("ej_fijo1");
    expect(r.registros["2026-07-13_ej_fijo1_1_peso"]).toBe("40");
  });

  it("corre los prefijos en domingo al lunes (checks, pesos y notas)", () => {
    const r = migrarV1aV2({
      rutina: rutinaV1(),
      registros: {
        "2026-07-12_MARTES_Hip Thrust con barra_0_check": true, // dom 12-jul
        "2026-07-12_MARTES_nota": "buena sesión",
        "2026-07-13_JUEVES_Press banca_0_check": true, // lunes: intacto
      },
    });
    const id = r.rutina.MARTES.ejercicios[0].id;
    expect(r.registros[`2026-07-13_${id}_0_check`]).toBe(true);
    expect(r.registros["2026-07-13_MARTES_nota"]).toBe("buena sesión");
    expect(Object.keys(r.registros).every((k) => k.startsWith("2026-07-13"))).toBe(true);
  });

  it("soporta nombres con `_` (parseo desde los extremos)", () => {
    const r = migrarV1aV2({
      rutina: rutinaV1(),
      registros: { "2026-07-13_MARTES_Peso_muerto raro_2_peso": "80" },
    });
    const id = r.rutina.MARTES.ejercicios[1].id;
    expect(r.registros[`2026-07-13_${id}_2_peso`]).toBe("80");
  });

  it("duplicados de nombre: el primer ejercicio se lleva el historial", () => {
    const r = migrarV1aV2({
      rutina: rutinaV1(),
      registros: { "2026-07-13_JUEVES_Press banca_0_check": true },
    });
    expect(r.registros["2026-07-13_ej_fijo1_0_check"]).toBe(true);
  });

  it("claves huérfanas (ejercicio borrado) no se migran pero se reportan", () => {
    const r = migrarV1aV2({
      rutina: rutinaV1(),
      registros: { "2026-07-13_MARTES_Ejercicio Borrado_0_check": true },
    });
    expect(Object.keys(r.registros)).toEqual([]);
    expect(r.huerfanas).toEqual(["2026-07-13_MARTES_Ejercicio Borrado_0_check"]);
  });

  it("colisión tras el shift de domingo: no sobrescribe la clave lunes", () => {
    const r = migrarV1aV2({
      rutina: rutinaV1(),
      registros: {
        "2026-07-13_JUEVES_Press banca_0_peso": "50", // lunes (gana)
        "2026-07-12_JUEVES_Press banca_0_peso": "45", // domingo → colisiona
      },
    });
    expect(r.registros["2026-07-13_ej_fijo1_0_peso"]).toBe("50");
    expect(r.colisiones).toBe(1);
  });

  it("invariante: migradas + huérfanas + colisiones = originales", () => {
    const r = migrarV1aV2({
      rutina: rutinaV1(),
      registros: {
        "2026-07-13_MARTES_Hip Thrust con barra_0_check": true,
        "2026-07-13_MARTES_Fantasma_0_check": true,
        "basura sin formato": "x",
      },
    });
    expect(Object.keys(r.registros).length + r.huerfanas.length + r.colisiones).toBe(3);
  });
});

describe("correrMigraciones (runner)", () => {
  const registrosV1 = { "2026-07-13_MARTES_Hip Thrust con barra_0_peso": "60" };

  it("migra, escribe el backup con los crudos ANTES y versiona al final", () => {
    const s = storageFalso({
      gym_rutina: JSON.stringify(rutinaV1()),
      gym_registros: JSON.stringify(registrosV1),
    });
    correrMigraciones(s);
    expect(s.getItem(CLAVE_VERSION)).toBe(String(SCHEMA_VERSION));
    const backup = JSON.parse(s.getItem(CLAVE_BACKUP_V1));
    expect(backup.v).toBe(1);
    expect(JSON.parse(backup.registros)).toEqual(registrosV1); // crudos originales
    const registros = JSON.parse(s.getItem("gym_registros"));
    expect(Object.keys(registros).some((k) => /_ej_[a-z0-9]+_0_peso$/.test(k))).toBe(true);
  });

  it("es idempotente: la segunda llamada no toca nada", () => {
    const s = storageFalso({
      gym_rutina: JSON.stringify(rutinaV1()),
      gym_registros: JSON.stringify(registrosV1),
    });
    correrMigraciones(s);
    const antes = JSON.stringify(s._dump());
    correrMigraciones(s);
    expect(JSON.stringify(s._dump())).toBe(antes);
  });

  it("instalación fresca: crea el v3 vacío y marca la versión", () => {
    const s = storageFalso();
    correrMigraciones(s);
    expect(s.getItem(CLAVE_VERSION)).toBe(String(SCHEMA_VERSION));
    expect(s.getItem(CLAVE_BACKUP_V1)).toBe(null);
    expect(leerDoc(JSON.parse(s.getItem(CLAVE_DATOS_V3)))).toEqual({
      sesiones: [], series: [], diagnostico: { clavesNoReconocidas: [], conflictos: [] },
    });
  });

  it("JSON corrupto: el crudo queda en el backup y la app arranca con {}", () => {
    const s = storageFalso({
      gym_rutina: JSON.stringify(rutinaV1()),
      gym_registros: "{corrupto!!!",
    });
    correrMigraciones(s);
    expect(JSON.parse(s.getItem(CLAVE_BACKUP_V1)).registros).toBe("{corrupto!!!");
    expect(JSON.parse(s.getItem("gym_registros"))).toEqual({});
    expect(s.getItem(CLAVE_VERSION)).toBe(String(SCHEMA_VERSION));
  });

  it("fallo a medias: restaura originales y NO versiona", () => {
    const rutinaRaw = JSON.stringify(rutinaV1());
    const registrosRaw = JSON.stringify(registrosV1);
    const s = storageFalso({ gym_rutina: rutinaRaw, gym_registros: registrosRaw });
    let fallos = 0;
    const setOriginal = s.setItem;
    s.setItem = (k, v) => {
      // falla la PRIMERA escritura de gym_registros (la del resultado migrado)
      if (k === "gym_registros" && fallos++ === 0) throw new Error("cuota llena");
      setOriginal(k, v);
    };
    correrMigraciones(s);
    expect(s.getItem("gym_rutina")).toBe(rutinaRaw);
    expect(s.getItem("gym_registros")).toBe(registrosRaw);
    expect(s.getItem(CLAVE_VERSION)).toBe(null);
    expect(s.getItem(CLAVE_ERROR_MIGRACION)).toContain("cuota");
    expect(s.getItem(CLAVE_BACKUP_V1)).not.toBe(null); // el backup quedó
  });

  it("cadena completa v1 → v4: versiona al día y siembra sesiones ya compactas", () => {
    const s = storageFalso({
      gym_rutina: JSON.stringify(rutinaV1()),
      gym_registros: JSON.stringify({
        "2026-07-13_MARTES_Hip Thrust con barra_0_check": true,
        "2026-07-13_MARTES_Hip Thrust con barra_0_peso": "60",
      }),
    });
    correrMigraciones(s);
    expect(s.getItem(CLAVE_VERSION)).toBe("4");
    expect(s.getItem(CLAVE_BACKUP_V1)).not.toBe(null);
    expect(s.getItem(CLAVE_BACKUP_V2)).not.toBe(null);
    expect(esCompacto(JSON.parse(s.getItem(CLAVE_DATOS_V3)))).toBe(true);
    const datos = leerDoc(JSON.parse(s.getItem(CLAVE_DATOS_V3)));
    expect(datos.sesiones).toHaveLength(1);
    expect(datos.series).toHaveLength(1);
    expect(datos.series[0].weightKg).toBe(60);
  });
});

// v2 ya migrado (claves por id, versión 2 estampada).
const rutinaV2 = () => ({
  MARTES: {
    label: "Lower", color: "#f00",
    ejercicios: [{ id: "ej_a", nombre: "Hip Thrust", series: 3, reps: 8 }],
  },
});
const registrosV2 = { "2026-07-13_ej_a_0_check": true, "2026-07-13_ej_a_0_peso": "60" };

describe("migrarV2aV3 (pura)", () => {
  it("devuelve el documento de sesiones + contadores", () => {
    const r = migrarV2aV3({ rutina: rutinaV2(), registros: registrosV2 });
    expect(r.datos.sesiones).toHaveLength(1);
    expect(r.datos.series).toHaveLength(1);
    expect(r.datos.diagnostico.clavesNoReconocidas).toEqual([]);
    expect(r.datos.diagnostico.incompletas).toBe(0);
  });
});

describe("correrMigraciones v2 → v3", () => {
  function storageV2() {
    return storageFalso({
      [CLAVE_VERSION]: "2",
      gym_rutina: JSON.stringify(rutinaV2()),
      gym_registros: JSON.stringify(registrosV2),
    });
  }

  it("siembra gym_data_v3, respalda v2 y NO re-migra v1", () => {
    const s = storageV2();
    correrMigraciones(s);
    expect(s.getItem(CLAVE_VERSION)).toBe("4");
    const datos = leerDoc(JSON.parse(s.getItem(CLAVE_DATOS_V3)));
    expect(datos.sesiones).toHaveLength(1);
    expect(datos.series).toHaveLength(1);
    const bk = JSON.parse(s.getItem(CLAVE_BACKUP_V2));
    expect(bk.v).toBe(2);
    expect(JSON.parse(bk.registros)).toEqual(registrosV2);
    expect(s.getItem(CLAVE_BACKUP_V1)).toBe(null); // no corrió v1→v2
    // el historial plano queda intacto
    expect(JSON.parse(s.getItem("gym_registros"))).toEqual(registrosV2);
  });

  it("es idempotente: la segunda llamada no toca nada", () => {
    const s = storageV2();
    correrMigraciones(s);
    const antes = JSON.stringify(s._dump());
    correrMigraciones(s);
    expect(JSON.stringify(s._dump())).toBe(antes);
  });

  it("fallo en v3: NO versiona, quita el v3 a medias y deja el historial intacto", () => {
    const s = storageV2();
    const setOriginal = s.setItem;
    s.setItem = (k, v) => {
      if (k === CLAVE_DATOS_V3) throw new Error("cuota llena v3");
      setOriginal(k, v);
    };
    correrMigraciones(s);
    expect(s.getItem(CLAVE_VERSION)).toBe("2"); // sigue en v2
    expect(s.getItem(CLAVE_DATOS_V3)).toBe(null); // rollback no destructivo
    expect(s.getItem(CLAVE_ERROR_MIGRACION)).toContain("v3");
    expect(JSON.parse(s.getItem("gym_registros"))).toEqual(registrosV2); // intacto
  });
});

describe("correrMigraciones v3 → v4 (formato compacto)", () => {
  // Documento v3 en el formato VERBOSO anterior, tal y como quedó guardado.
  const docVerboso = {
    sesiones: [{
      id: "ses_legacy_2026-07-13_MARTES", routineDayId: "MARTES", routineDayLabel: "Lower",
      weekKey: "2026-07-13", startedAt: null, finishedAt: null, status: "completed",
      notes: "", legacy: true,
    }],
    series: [{
      id: "set_legacy_2026-07-13_ej_a_0", sessionId: "ses_legacy_2026-07-13_MARTES",
      routineExerciseId: "ej_a", exerciseNameSnapshot: "Hip Thrust con barra", setNumber: 0,
      weightKg: 60, reps: null, repsSource: null, targetRepsSnapshot: 8, rir: null,
      type: "working", completed: true, completedAt: null, orphaned: false, legacy: true,
    }],
    diagnostico: { clavesNoReconocidas: [], conflictos: [] },
  };

  const storageV3 = (doc = docVerboso) => storageFalso({
    gym_schema_version: "3",
    gym_rutina: JSON.stringify({ MARTES: { label: "Lower", color: "#f00", ejercicios: [{ id: "ej_a", nombre: "Hip Thrust con barra", series: 1, reps: 8 }] } }),
    gym_registros: JSON.stringify({ "2026-07-13_ej_a_0_check": true, "2026-07-13_ej_a_0_peso": "60" }),
    [CLAVE_DATOS_V3]: JSON.stringify(doc),
  });

  it("compacta el documento y sube la versión a 4", () => {
    const s = storageV3();
    correrMigraciones(s);
    expect(s.getItem(CLAVE_VERSION)).toBe("4");
    expect(esCompacto(JSON.parse(s.getItem(CLAVE_DATOS_V3)))).toBe(true);
  });

  it("no pierde NADA: lo guardado se expande al documento original", () => {
    const s = storageV3();
    correrMigraciones(s);
    expect(leerDoc(JSON.parse(s.getItem(CLAVE_DATOS_V3)))).toEqual(docVerboso);
  });

  it("ocupa bastante menos que antes", () => {
    const s = storageV3();
    const antes = s.getItem(CLAVE_DATOS_V3).length;
    correrMigraciones(s);
    expect(s.getItem(CLAVE_DATOS_V3).length).toBeLessThan(antes);
  });

  it("no toca el historial plano ni la rutina", () => {
    const s = storageV3();
    const rutina = s.getItem("gym_rutina");
    const registros = s.getItem("gym_registros");
    correrMigraciones(s);
    expect(s.getItem("gym_rutina")).toBe(rutina);
    expect(s.getItem("gym_registros")).toBe(registros);
  });

  it("es idempotente: volver a correrla no cambia nada", () => {
    const s = storageV3();
    correrMigraciones(s);
    const tras1 = s.getItem(CLAVE_DATOS_V3);
    s.setItem(CLAVE_VERSION, "3"); // forzar que lo reintente sobre datos ya compactos
    correrMigraciones(s);
    expect(s.getItem(CLAVE_DATOS_V3)).toBe(tras1);
    expect(s.getItem(CLAVE_VERSION)).toBe("4");
  });

  it("un documento ya compacto se reconoce y solo se versiona", () => {
    const s = storageV3(comprimirDoc(docVerboso));
    const antes = s.getItem(CLAVE_DATOS_V3);
    correrMigraciones(s);
    expect(s.getItem(CLAVE_DATOS_V3)).toBe(antes);
    expect(s.getItem(CLAVE_VERSION)).toBe("4");
  });

  it("si no se puede escribir: NO versiona y deja el formato anterior legible", () => {
    const s = storageV3();
    const original = s.getItem(CLAVE_DATOS_V3);
    const setItem = s.setItem.bind(s);
    s.setItem = (k, v) => {
      if (k === CLAVE_DATOS_V3) throw new Error("cuota llena");
      return setItem(k, v);
    };
    correrMigraciones(s);
    expect(s.getItem(CLAVE_VERSION)).toBe("3");                 // reintenta en la próxima carga
    expect(s.getItem(CLAVE_DATOS_V3)).toBe(original);           // intacto
    expect(leerDoc(JSON.parse(s.getItem(CLAVE_DATOS_V3)))).toEqual(docVerboso); // y sigue leyéndose
    expect(s.getItem(CLAVE_ERROR_MIGRACION)).toContain("cuota llena");
  });

  it("instalación fresca ya nace en formato compacto", () => {
    const s = storageFalso();
    correrMigraciones(s);
    expect(esCompacto(JSON.parse(s.getItem(CLAVE_DATOS_V3)))).toBe(true);
  });
});
