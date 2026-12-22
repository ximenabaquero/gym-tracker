// Comprueba que las acciones que evitan perder datos están de verdad en pantalla. La copia
// de seguridad llegó a estar programada y probada sin que ningún componente la usara.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { rutinaVacia } from "../constants/plantillas.js";
import { conEjercicioNuevo } from "../utils/rutinaEdicion.js";
import { crearEjercicioRutina, estadoInicial, rutinaActiva, rutinaDesdeMapa } from "../utils/esquemaV2.js";
import * as almacen from "../utils/almacen.js";
import { ctxDe } from "../utils/estado.testutil.js";

let gym;
vi.mock("../context/GymContext.jsx", () => ({ useGym: () => gym }));

const { default: RutinaEditor } = await import("./editor/RutinaEditor.jsx");
const { default: Onboarding } = await import("./onboarding/Onboarding.jsx");
const { default: AvisoGuardado } = await import("./layout/AvisoGuardado.jsx");
const { default: GuiaHoy } = await import("./catalogo/GuiaHoy.jsx");
const { default: TrackerView } = await import("./tracker/TrackerView.jsx");
const { default: HistorialView } = await import("./historial/HistorialView.jsx");

beforeEach(() => {
  const rutina = rutinaDesdeMapa(rutinaVacia());
  gym = { rutina, rutinaEdit: rutina, ajustes: { weeklyGoalDays: 4, defaultWeightStep: 2.5 }, tema: "dark", nombre: "XIME", rirActivo: false, salidaPendiente: null, falloGuardado: false };
});

describe("editor de rutina", () => {
  it("un día vacío ofrece agregar ejercicios", () => {
    const html = renderToStaticMarkup(<RutinaEditor />);
    expect(html).toContain("DÍA DE DESCANSO");
    expect(html).toContain("+ agregar");
    expect(html).toContain("del catálogo");
  });

  it("un día con ejercicios se puede marcar como descanso", () => {
    gym.rutinaEdit = conEjercicioNuevo(gym.rutina, "LUNES", crearEjercicioRutina({ name: "Remo" }));
    const html = renderToStaticMarkup(<RutinaEditor />);
    expect(html).toContain("marcar descanso");
    expect(html).not.toContain("DÍA DE DESCANSO");
  });

  it("tiene descargar y restaurar copia de seguridad", () => {
    const html = renderToStaticMarkup(<RutinaEditor />);
    expect(html).toContain("Descargar copia");
    expect(html).toContain("Restaurar copia");
  });
});

describe("meta semanal", () => {
  it("se puede cambiar desde Rutina", () => {
    const html = renderToStaticMarkup(<RutinaEditor />);
    expect(html).toContain("Meta semanal");
    expect(html).toContain(">4</span>");
    expect(html).toContain('aria-label="Subir días"');
  });
});

// Lo que enseñan Hoy e Historial sale de las sesiones, no de la rutina de ahora.
describe("Hoy e Historial sobre sesiones", () => {
  const W = "2026-07-13";
  const ctx = ctxDe(W, "MARTES");

  beforeEach(() => {
    let e = estadoInicial({ MARTES: { label: "Lower A", color: "#FF6B9D", ejercicios: [
      { id: "ej_a", nombre: "Hip Thrust", series: 3, reps: 8, calentamiento: 1, catalogoId: "1409" },
    ] } });
    e = almacen.conPeso(e, ctxDe("2026-07-06", "MARTES"), "ej_a", 0, "50");
    e = almacen.conPeso(e, ctx, "ej_a", 1, "62,5");
    e = almacen.conRir(e, ctx, "ej_a", 1, "0");
    e = almacen.conEjercicioCompleto(e, ctx, "ej_a");
    e = almacen.conNota(e, ctx, "me sentí fuerte");
    const dias = almacen.vistaDeSemana(e, W);
    Object.assign(gym, {
      estado: e, rutina: rutinaActiva(e), dias, semana: W, semanaActualKey: W, esSemanaActual: true, hoy: "MARTES", diaActivo: "MARTES",
      rirActivo: true, streak: 2, hoyBtnRef: {}, finRef: {}, ejercicioRefs: { current: [] },
      progresoDia: (d) => almacen.progresoDeDia(dias[d]), diaCompletado: (d) => almacen.diaCompletado(dias[d]),
      volumenDia: (d) => almacen.volumenDeDia(dias[d]), duracionDia: (d) => almacen.duracionDeDia(dias[d]),
      recordDeSemana: () => ({ peso: 62.5, anterior: 50 }),
      indiceMaxPesos: almacen.indiceMaxPesos(e), records: { ej_a: { peso: 62.5, semana: W } },
    });
  });

  it("Hoy enseña pesos, RIR, calentamiento, récord, notas, guía, volumen y resumen", () => {
    const html = renderToStaticMarkup(<TrackerView />);
    for (const texto of [
      "Lower A", "¡Día completado!", "Cómo hacer Hip Thrust", "2 × 8 reps + 1 cal.", "Serie 1 (calentamiento), completada",
      'value="62.5"', "↑ 50 kg", "Repeticiones en reserva de la serie 2", "🏆 PR", "me sentí fuerte", "≈ 500 kg movidos",
      "Resumen semanal", "🔥 2 semanas", "al menos 4 días por semana",
    ]) expect(html).toContain(texto);
    expect(html).toMatch(/rir-input anotado"[^>]*value="0"/);
  });

  it("Historial enseña el día completado, el récord, la progresión y la nota de esa semana", () => {
    const html = renderToStaticMarkup(<HistorialView />);
    for (const texto of ["Tus récords", "Ver el historial de Hip Thrust", "62.5 kg max", "me sentí fuerte", "✓"]) expect(html).toContain(texto);
  });
});

describe("onboarding", () => {
  it("permite restaurar una copia (teléfono nuevo)", () => {
    expect(renderToStaticMarkup(<Onboarding />)).toContain("Restaurar una copia");
  });
});

describe("aviso de guardado", () => {
  it("solo aparece cuando no se pudo guardar", () => {
    expect(renderToStaticMarkup(<AvisoGuardado />)).toBe("");
    gym.falloGuardado = true;
    expect(renderToStaticMarkup(<AvisoGuardado />)).toContain("no se están guardando");
  });
});

describe("guía de hoy", () => {
  it("lista los ejercicios de hoy, y al que no tiene guía le ofrece elegirla", () => {
    gym.hoy = "MARTES";
    const conDos = conEjercicioNuevo(gym.rutina, "MARTES", crearEjercicioRutina({ name: "Hip Thrust", targetSets: 4, targetReps: 8, libraryId: "1409" }));
    gym.rutina = conEjercicioNuevo(conDos, "MARTES", crearEjercicioRutina({ name: "Invento mío" }));
    const html = renderToStaticMarkup(<GuiaHoy abierto={null} />);
    expect(html).toContain("Cómo hacer Hip Thrust");
    expect(html).toContain("4 × 8 reps");
    expect(html).toContain("Elegir la guía de Invento mío");
    expect(html.match(/Sin guía/g)).toHaveLength(1);
  });

  it("en un día de descanso lo dice y ofrece el catálogo", () => {
    gym.hoy = "LUNES";
    const html = renderToStaticMarkup(<GuiaHoy abierto={null} />);
    expect(html).toContain("Hoy te toca descanso");
    expect(html).toContain("ver todo el catálogo");
  });
});
