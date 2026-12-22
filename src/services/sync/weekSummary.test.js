import { describe, it, expect } from "vitest";
import * as almacen from "../../utils/almacen.js";
import { ctxDe, estadoConPesos } from "../../utils/estado.testutil.js";
import { generarTextoResumen } from "../../utils/resumen.js";
import { SIN_RED, USER } from "./supabaseSimulado.js";
import { buildWeekSummaries, pushWeekSummaries } from "./weekSummary.js";

const [W1, W2, W3] = ["2026-06-29", "2026-07-06", "2026-07-13"]; // lunes consecutivos
const conMeta = (estado, days) => ({
  ...estado, userSettings: { ...estado.userSettings, weeklyGoalDays: days, weeklyGoalHistory: [{ fromWeek: null, days }] },
});
// Un martes por semana, con meta de un día.
const base = (pesos) => conMeta(estadoConPesos(pesos, { hechas: true }), 1);
const fila = (estado, semana, actual = W3) => buildWeekSummaries(estado, actual).find((f) => f.week_key === semana);

describe("buildWeekSummaries", () => {
  it("resume una semana con los mismos números que enseña la app", () => {
    const estado = base({ [W1]: { ej_a: [60, 60] }, [W2]: { ej_a: [62.5, 60] } });
    expect(fila(estado, W2)).toEqual({
      week_key: W2, goal_days: 1, completed_dates: ["2026-07-07"], started_dates: [],
      volume_kg: 1225, volume_estimated: true, streak_weeks: 2,
      records: [{ name: "ej_a", weightKg: 62.5, previousKg: 60 }],
      last_completed_at: "2026-07-14T18:00:00.000Z",
    });
    expect(generarTextoResumen(estado, W2, "XIME", W2)).toMatch(/ej_a — 62.5 kg \(antes 60\)[\s\S]*2 semanas[\s\S]*≈ 1225 kg/);
  });

  it("con todas las repeticiones anotadas el volumen no es estimado", () => {
    let estado = base({ [W1]: { ej_a: [60] } });
    estado = almacen.conReps(estado, ctxDe(W1, "MARTES"), "ej_a", 0, "8");
    expect(fila(estado, W1)).toMatchObject({ volume_kg: 480, volume_estimated: false });
  });

  it("un día a medias es empezado; anotar solo un peso o una nota no lo es", () => {
    const pesos = estadoConPesos({ [W1]: { ej_a: [60, 60] } });
    expect(fila(pesos, W1)).toMatchObject({ completed_dates: [], started_dates: [], volume_kg: 0 });
    const media = almacen.conSeriesMarcadasHasta(pesos, ctxDe(W1, "MARTES"), "ej_a", 0);
    expect(fila(media, W1)).toMatchObject({ completed_dates: [], started_dates: ["2026-06-30"], last_completed_at: null });
  });

  it("rellenar un día pasado cuenta el día, sin inventar la hora", () => {
    let estado = estadoConPesos({ [W1]: { ej_a: [60] } });
    estado = almacen.conEjercicioCompleto(estado, ctxDe(W1, "MARTES", { enVivo: false }), "ej_a");
    expect(fila(estado, W1)).toMatchObject({ completed_dates: ["2026-06-30"], last_completed_at: null });
  });

  it("dos sesiones del mismo día (creadas en dos teléfonos) son un solo día", () => {
    const estado = base({ [W1]: { ej_a: [60] } });
    const doble = { ...estado, sessions: [...estado.sessions, { ...estado.sessions[0], id: "otra", status: "abandoned" }] };
    expect(fila(doble, W1)).toMatchObject({ completed_dates: ["2026-06-30"], started_dates: [] });
  });

  it("una semana borrada sale a cero, y la semana actual sale aunque esté vacía", () => {
    const estado = almacen.sinSemana(base({ [W1]: { ej_a: [60] }, [W2]: { ej_a: [70] } }), W2, "2026-07-20T00:00:00.000Z");
    expect(buildWeekSummaries(estado, W3).map((f) => f.week_key)).toEqual([W1, W2, W3]);
    expect(fila(estado, W2)).toMatchObject({ completed_dates: [], volume_kg: 0, records: [], streak_weeks: 1 });
    expect(fila(estado, W3)).toMatchObject({ goal_days: 1, completed_dates: [], streak_weeks: 0 });
  });
});

describe("pushWeekSummaries", () => {
  function crearCliente(respuestas = []) {
    const c = {
      subidas: [],
      from: (tabla) => ({
        upsert: (filas, { onConflict }) => {
          c.subidas.push({ tabla, onConflict, filas });
          return { abortSignal: async () => respuestas.shift() ?? { error: null, status: 201 } };
        },
      }),
    };
    return c;
  }
  const subir = (cliente, estado, extra) =>
    pushWeekSummaries(cliente, USER, { getState: () => estado, currentWeek: W3, sleep: async () => {}, isOnline: () => true, ...extra });

  it("la primera vez sube todas las semanas; después, solo las que cambian", async () => {
    const cliente = crearCliente();
    const estado = base({ [W1]: { ej_a: [60] }, [W2]: { ej_a: [70] } });
    expect(await subir(cliente, estado)).toMatchObject({ ok: true, pushed: 3 });
    expect(cliente.subidas[0]).toMatchObject({ tabla: "gym_week_summaries", onConflict: "user_id,week_key" });
    expect(cliente.subidas[0].filas[0]).toMatchObject({ user_id: USER, week_key: W1 });

    expect(await subir(cliente, estado)).toMatchObject({ ok: true, pushed: 0 });
    expect(cliente.subidas).toHaveLength(1);

    // Corregir W1 cambia también W2: 70 kg deja de ser récord.
    await subir(cliente, almacen.conPeso(estado, ctxDe(W1, "MARTES"), "ej_a", 0, "75"));
    expect(cliente.subidas[1].filas.map((f) => f.week_key)).toEqual([W1, W2]);
    expect(cliente.subidas[1].filas[1].records).toEqual([]);
  });

  it("si falla la red lo dice, y la próxima vez lo vuelve a intentar", async () => {
    const cliente = crearCliente([SIN_RED, SIN_RED, SIN_RED]);
    const estado = base({ [W1]: { ej_a: [60] } });
    expect(await subir(cliente, estado)).toMatchObject({ ok: false, reason: "network", pushed: 0 });
    expect(await subir(cliente, estado)).toMatchObject({ ok: true, pushed: 2 });
  });

  it("sin sesión o sin estado no sube nada", async () => {
    const cliente = crearCliente();
    expect(await pushWeekSummaries(cliente, null, { getState: () => null, isOnline: () => true })).toMatchObject({ reason: "no-user" });
    expect(await subir(cliente, null)).toMatchObject({ reason: "no-state" });
    expect(cliente.subidas).toEqual([]);
  });
});
