import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cargarEstado, guardarEstado, guardarPreImport, iguales, CLAVE_ESTADO, PREFIJO_BACKUP_V1, CLAVE_PRE_IMPORT } from "./persistenciaV2.js";
import { comprimirEstado, expandirEstado } from "./compactoV2.js";
import { normalizarEstado, estadoInicial } from "./esquemaV2.js";
import { migrateV1ToV2 } from "./migrateV1ToV2.js";
import * as almacen from "./almacen.js";
import { claveRegistro, claveNota } from "./registros.js";
import { addDiasKey } from "./fecha.js";
import { RUTINA_DEFAULT, DIAS } from "../constants/rutina.js";
import { asignarIds } from "./estado.testutil.js";

const W = "2026-07-13";
const AHORA = new Date(2026, 6, 17, 12);

// localStorage de mentira, con límite opcional de caracteres.
function almacenamiento(inicial = {}, limite = Infinity) {
  const m = new Map(Object.entries(inicial));
  const total = () => [...m].reduce((n, [k, v]) => n + k.length + v.length, 0);
  return {
    get length() { return m.size; },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => m.get(k) ?? null,
    removeItem: (k) => { m.delete(k); },
    setItem(k, v) {
      const antes = m.get(k);
      m.set(k, String(v));
      if (total() <= limite) return;
      if (antes === undefined) m.delete(k); else m.set(k, antes);
      throw new DOMException("lleno", "QuotaExceededError");
    },
    volcado: () => Object.fromEntries(m),
    total,
  };
}

const rutina = { MARTES: { label: "Lower", color: "#f00", ejercicios: [{ id: "ej_a", nombre: "Hip Thrust", series: 2, reps: 10 }] } };
const registros = {
  [claveRegistro(W, "ej_a", 0)]: true, [claveRegistro(W, "ej_a", 0, "peso")]: "62,5",
  [claveNota(W, "MARTES")]: "ok",
};
const antiguas = () => ({ gym_rutina: JSON.stringify(rutina), gym_registros: JSON.stringify(registros), gym_schema_version: "4" });
const backups = (s) => Object.keys(s.volcado()).filter((k) => k.startsWith(PREFIJO_BACKUP_V1));

beforeEach(() => { vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => vi.restoreAllMocks());

describe("primera carga con datos antiguos", () => {
  it("guarda la copia intacta, migra y borra las claves antiguas", () => {
    const s = almacenamiento({ ...antiguas(), gym_theme: "light" });
    const { estado, sinGuardar } = cargarEstado(s, AHORA);
    expect(sinGuardar).toBe(false);
    expect(estado.sessions[0].exercises[0].sets[0].weight).toBe(62.5);
    const [copia] = backups(s);
    expect(JSON.parse(s.getItem(copia)).claves).toEqual(antiguas()); // los textos, byte a byte
    expect(s.getItem("gym_registros")).toBeNull();
    expect(s.getItem("gym_theme")).toBe("light"); // las preferencias no se tocan
    // La copia sirve de verdad: migrarla de nuevo da el mismo estado.
    expect(migrateV1ToV2(JSON.parse(s.getItem(copia)))).toEqual(estado);
  });

  it("la segunda carga lee lo mismo y no crea otra copia", () => {
    const s = almacenamiento(antiguas());
    const { estado } = cargarEstado(s, AHORA);
    const antes = s.volcado();
    expect(cargarEstado(s, new Date(2026, 7, 1))).toEqual({ estado, sinGuardar: false });
    expect(s.volcado()).toEqual(antes);
  });

  it("si no cabe, no toca nada antiguo, lo dice, y lo consigue cuando hay sitio", () => {
    const s = almacenamiento(antiguas(), almacenamiento(antiguas()).total() + 50);
    const { estado, sinGuardar } = cargarEstado(s, AHORA);
    expect(sinGuardar).toBe(true);
    expect(estado.sessions).toHaveLength(1); // aun así se puede ver y exportar
    expect(s.volcado()).toMatchObject(antiguas());
    expect(s.getItem(CLAVE_ESTADO)).toBeNull();

    const libre = almacenamiento(s.volcado());
    expect(guardarEstado(estado, libre, AHORA)).toBe(true);
    expect(backups(libre)).toHaveLength(1);
    expect(libre.getItem("gym_registros")).toBeNull();
  });

  it("si cabe la copia pero no el estado, conserva lo antiguo y no repite la copia", () => {
    const base = almacenamiento(antiguas()).total();
    const copia = JSON.stringify({ capturedAt: AHORA.toISOString(), claves: antiguas() }).length + 60;
    const s = almacenamiento(antiguas(), base + copia);
    expect(cargarEstado(s, AHORA).sinGuardar).toBe(true);
    expect(cargarEstado(s, new Date(2026, 6, 18)).sinGuardar).toBe(true);
    expect(backups(s)).toHaveLength(1);
    expect(s.volcado()).toMatchObject(antiguas());
  });

  it("si lo escrito no se lee igual, lo deshace", () => {
    const s = almacenamiento(antiguas());
    const leer = s.getItem;
    s.getItem = (k) => (k === CLAVE_ESTADO && leer(k) ? leer(k).replace("62.5", "26.5") : leer(k));
    expect(cargarEstado(s, AHORA).sinGuardar).toBe(true);
    expect(leer(CLAVE_ESTADO)).toBeNull();
    expect(leer("gym_registros")).toBe(antiguas().gym_registros);
  });

  it("si se cortó antes de borrar, la siguiente carga limpia; pero no lo que no tenga copia", () => {
    const s = almacenamiento(antiguas());
    cargarEstado(s, AHORA);
    for (const [k, v] of Object.entries(antiguas())) s.setItem(k, v);
    cargarEstado(s, AHORA);
    expect(s.getItem("gym_registros")).toBeNull();
    s.setItem("gym_registros", '{"otra":"cosa"}');
    cargarEstado(s, AHORA);
    expect(s.getItem("gym_registros")).toBe('{"otra":"cosa"}');
  });
});

describe("otras cargas", () => {
  it("una instalación nueva no tiene nada", () => {
    expect(cargarEstado(almacenamiento(), AHORA)).toEqual({ estado: null, sinGuardar: false });
  });

  it("un estado dañado se aparta en vez de perderse", () => {
    const s = almacenamiento({ [CLAVE_ESTADO]: "{roto" });
    expect(cargarEstado(s, AHORA).estado).toBeNull();
    expect(s.getItem(CLAVE_ESTADO + "_corrupto")).toBe("{roto");
  });

  it("se aparta aunque no quepa dos veces, y el siguiente guardado no lo pisa", () => {
    const texto = "{roto" + "x".repeat(3000);
    const s = almacenamiento({ [CLAVE_ESTADO]: texto }, 4000);
    expect(cargarEstado(s, AHORA)).toEqual({ estado: null, sinGuardar: false });
    guardarEstado(normalizarEstado(estadoInicial(rutina)), s, AHORA);
    expect(s.getItem(CLAVE_ESTADO + "_corrupto")).toBe(texto);
  });

  it("guardarPreImport deja una copia que se puede volver a leer", () => {
    const s = almacenamiento(antiguas());
    const { estado } = cargarEstado(s, AHORA);
    expect(guardarPreImport(s, AHORA)).toBe(true);
    expect(expandirEstado(JSON.parse(s.getItem(CLAVE_PRE_IMPORT)).estado)).toEqual(estado);
    expect(guardarPreImport(almacenamiento(), AHORA)).toBe(false);
  });
});

describe("formato en disco", () => {
  // Una sesión con todo lo raro: borrados, dropset, RIR 0, fechas propias, campos futuros.
  const ctx = (h, m) => ({ semana: W, dia: "MARTES", fechaHoy: "2026-07-14", ahora: new Date(2026, 6, 14, h, m, 7, 123).toISOString(), enVivo: true });
  const complejo = () => {
    let e = normalizarEstado(estadoInicial(rutina));
    e = almacen.conPeso(e, ctx(18, 0), "ej_a", 0, "62,5");
    e = almacen.conSeriesMarcadasHasta(e, ctx(18, 1), "ej_a", 0);
    e = almacen.conRir(e, ctx(18, 2), "ej_a", 0, 0);
    e = almacen.conReps(e, ctx(18, 3), "ej_a", 1, 7);
    e = almacen.conNota(e, ctx(18, 4), 'con "comillas" y 🍑');
    const s = structuredClone(e.sessions[0]);
    s.futuro = { a: 1 };
    s.exercises[0].sets[1] = { ...s.exercises[0].sets[1], setType: "dropset", setIndex: 5, deletedAt: s.updatedAt, otro: [1, null] };
    s.exercises[0].supersetGroupId = "no-es-uuid";
    s.exercises[0].notes = "agarre ancho";
    const orphan = { ...structuredClone(s), id: "raro", weekday: null, color: null, updatedAt: "fecha rara", deletedAt: s.updatedAt, exercises: [] };
    return normalizarEstado({ ...e, sessions: [s, orphan] });
  };

  it("escribir y leer devuelve exactamente el mismo estado", () => {
    const e = complejo();
    expect(expandirEstado(comprimirEstado(e))).toEqual(e);
    expect(normalizarEstado(expandirEstado(comprimirEstado(e)))).toEqual(e);
  });

  it("también lee un estado v2 sin comprimir, y rechaza lo que no lo es", () => {
    const e = complejo();
    expect(expandirEstado(JSON.stringify(e))).toEqual(e);
    for (const malo of ["{}", "null", "[]", '{"compacto":99,"filas":[],"routines":[]}']) expect(() => expandirEstado(malo)).toThrow();
  });

  it("dos años de entrenos, con su copia y sus claves antiguas, caben en 5 M de caracteres", () => {
    const r = asignarIds(RUTINA_DEFAULT);
    const reg = {};
    for (let n = 0; n < 104; n++) {
      for (const d of DIAS) for (const e of r[d].ejercicios) for (let i = 0; i < e.series; i++) {
        const k = addDiasKey(W, -7 * n);
        reg[claveRegistro(k, e.id, i)] = true;
        reg[claveRegistro(k, e.id, i, "peso")] = String(40 + (n % 20) * 2.5);
      }
    }
    const s = almacenamiento({ gym_rutina: JSON.stringify(r), gym_registros: JSON.stringify(reg) }, 5_000_000);
    const { estado, sinGuardar } = cargarEstado(s, AHORA);
    expect(sinGuardar).toBe(false);
    expect(s.getItem(CLAVE_ESTADO).length).toBeLessThan(1_200_000);
    expect(iguales(cargarEstado(s, AHORA).estado, estado)).toBe(true);
  });
});
