import { describe, it, expect } from "vitest";
import * as almacen from "./almacen.js";
import { crearSesion } from "./esquemaV2.js";
import { estadoDe, ctxDe } from "./estado.testutil.js";
import { addDiasKey } from "./fecha.js";

const W = "2026-07-13";
const W_ANT = "2026-07-06";
const EJ = "ej_a";
const DIA = "MARTES";
const ctx = ctxDe(W, DIA);
const ctxAnt = ctxDe(W_ANT, DIA);

const mapa = (series = 4, extra = {}) => ({
  MARTES: { label: "Lower", color: "#f00", ejercicios: [
    { id: EJ, nombre: "Hip Thrust", series, reps: 10, ...extra },
    { id: "ej_otro", nombre: "Otro", series: 1, reps: 10 },
  ] },
  JUEVES: { label: "Upper", color: "#00f", ejercicios: [{ id: "ej_c", nombre: "Remo", series: 2, reps: 10 }] },
});
const soloUno = (series, extra) => {
  const m = mapa(series, extra);
  m.MARTES.ejercicios.pop();
  return m;
};

// 60 (hecha) y 62.5 esta semana; 55 la anterior; una nota.
function base(m = mapa()) {
  let e = estadoDe(m);
  e = almacen.conPeso(e, ctxAnt, EJ, 0, "55");
  if (m.MARTES.ejercicios.length > 1) e = almacen.conPeso(e, ctxAnt, "ej_otro", 0, "40");
  e = almacen.conPeso(e, ctx, EJ, 0, "60");
  e = almacen.conSeriesMarcadasHasta(e, ctx, EJ, 0);
  e = almacen.conPeso(e, ctx, EJ, 1, "62.5");
  return almacen.conNota(e, ctx, "buen día");
}
const vista = (e, semana = W, dia = DIA) => almacen.vistaDeDia(e, semana, dia);
const ej = (e, semana = W, clave = EJ) => vista(e, semana).exercises.find((x) => x.exerciseKey === clave);
const serie = (e, i, semana = W) => ej(e, semana).sets[i];

describe("lecturas", () => {
  const e = base();

  it("el peso de una serie es un número, o null si no se anotó", () => {
    expect(serie(e, 0).weight).toBe(60);
    expect(serie(e, 2).weight).toBe(null);
  });

  it("el peso de la semana anterior mira exactamente 7 días atrás", () => {
    expect(serie(e, 0).pesoAnterior).toBe(55);
    expect(serie(e, 1).pesoAnterior).toBe(null);
    expect(serie(e, 0, W_ANT).pesoAnterior).toBe(null);
  });

  it("distingue una serie marcada de una solo con peso", () => {
    expect(serie(e, 0).completed).toBe(true);
    expect(serie(e, 1).completed).toBe(false); // tiene peso pero no está marcada
  });

  it("completasHasta exige TODAS las anteriores, no solo la tocada", () => {
    expect(almacen.completasHasta(ej(e), 0)).toBe(true);
    expect(almacen.completasHasta(ej(e), 1)).toBe(false);
    const conHueco = { sets: [0, 1, 2].map((setIndex) => ({ setIndex, completed: setIndex !== 1 })) };
    expect(almacen.completasHasta(conHueco, 2)).toBe(false);
  });

  it("la nota del día, o cadena vacía", () => {
    expect(vista(e).notes).toBe("buen día");
    expect(vista(e, W, "JUEVES").notes).toBe("");
  });

  it("un día sin sesión enseña lo que toca según la rutina", () => {
    const v = vista(e, W, "JUEVES");
    expect(v).toMatchObject({ label: "Upper", color: "#00f", sesion: null });
    expect(v.exercises[0]).toMatchObject({ exerciseKey: "ej_c", name: "Remo", targetSets: 2, targetReps: 10, warmupSets: 0 });
    expect(v.exercises[0].sets.every((s) => !s.completed && s.weight === null)).toBe(true);
  });

  it("vistaDeSemana da lo mismo que cada vistaDeDia", () => {
    const semana = almacen.vistaDeSemana(estadoDe({}), W);
    expect(Object.keys(semana)).toHaveLength(7);
    expect(almacen.vistaDeSemana(e, W).MARTES).toEqual(vista(e));
  });
});

describe("escrituras: no mutan y son precisas", () => {
  it("ninguna escritura toca el estado que recibe", () => {
    const e = base();
    const copia = structuredClone(e);
    almacen.conPeso(e, ctx, EJ, 0, "70");
    almacen.conSeriesMarcadasHasta(e, ctx, EJ, 2);
    almacen.sinSeriesDesde(e, ctx, EJ, 0);
    almacen.conEjercicioCompleto(e, ctx, EJ);
    almacen.sinEjercicio(e, ctx, EJ);
    almacen.conNota(e, ctx, "otra");
    almacen.sinSemana(e, W, ctx.ahora);
    almacen.conPesoPropagado(e, ctx, EJ, 0, "70");
    expect(e).toEqual(copia);
  });

  it("conPeso escribe, y un valor vacío lo deja en null", () => {
    expect(serie(almacen.conPeso(base(), ctx, EJ, 0, "70"), 0).weight).toBe(70);
    expect(serie(almacen.conPeso(base(), ctx, EJ, 0, ""), 0).weight).toBe(null);
  });

  it("un peso tecleado con coma se guarda como número", () => {
    expect(serie(almacen.conPeso(base(), ctx, EJ, 0, "62,5"), 0).weight).toBe(62.5);
    expect(serie(almacen.conPeso(base(), ctx, EJ, 0, "abc"), 0).weight).toBe(null);
  });

  it("escribir lo que ya había, o borrar lo que no estaba, no cambia nada", () => {
    const e = base();
    expect(almacen.conPeso(e, ctx, EJ, 0, "60")).toBe(e);
    const vacio = estadoDe(mapa());
    expect(almacen.conPeso(vacio, ctx, EJ, 0, "")).toBe(vacio); // no crea una sesión vacía
    expect(almacen.conNota(vacio, ctx, "")).toBe(vacio);
  });

  it("solo cambian de fecha las filas tocadas", () => {
    const ahora = "2026-07-14T20:00:00.000Z";
    const e = almacen.conPeso(base(), { ...ctx, ahora }, EJ, 0, "70");
    const s = almacen.sesionDe(e, W, DIA);
    expect(s.updatedAt).toBe(ahora);
    expect(s.exercises.map((x) => x.updatedAt === ahora)).toEqual([true, false]);
    expect(s.exercises[0].sets.map((x) => x.updatedAt === ahora)).toEqual([true, false, false, false]);
    expect(almacen.sesionDe(e, W_ANT, DIA).updatedAt).not.toBe(ahora);
  });

  it("conPesoPropagado solo toca las series POSTERIORES", () => {
    const r = almacen.conPesoPropagado(base(), ctx, EJ, 0, "70");
    expect(ej(r).sets.map((s) => s.weight)).toEqual([60, 70, 70, 70]); // la de origen no cambia
  });

  it("conSeriesMarcadasHasta marca hasta ahí y DESMARCA lo de después", () => {
    const previo = almacen.conEjercicioCompleto(base(), ctx, EJ);
    const r = almacen.conSeriesMarcadasHasta(previo, ctx, EJ, 1);
    expect(ej(r).sets.map((s) => s.completed)).toEqual([true, true, false, false]);
    expect(serie(r, 3).completedAt).toBe(null);
  });

  it("marcar y desmarcar NO borra los pesos anotados", () => {
    const marcado = almacen.conSeriesMarcadasHasta(base(), ctx, EJ, 2);
    const desmarcado = almacen.sinSeriesDesde(marcado, ctx, EJ, 0);
    expect(serie(desmarcado, 0).weight).toBe(60);
    expect(serie(desmarcado, 1).weight).toBe(62.5);
  });

  it("conEjercicioCompleto / sinEjercicio son inversas entre sí", () => {
    const completo = almacen.conEjercicioCompleto(base(), ctx, EJ);
    expect(ej(completo).sets.every((s) => s.completed)).toBe(true);
    const vacio = almacen.sinEjercicio(completo, ctx, EJ);
    expect(ej(vacio).sets.some((s) => s.completed)).toBe(false);
  });

  it("sinSemana quita solo esa semana y deja el resto intacto", () => {
    const e = base();
    const r = almacen.sinSemana(e, W, ctx.ahora);
    expect(vista(r).sesion).toBe(null);
    expect(serie(r, 0).weight).toBe(null);
    expect(serie(r, 0, W_ANT).weight).toBe(55);
    expect(ej(r, W_ANT, "ej_otro").sets[0].weight).toBe(40);
  });

  it("sinSemana es un borrado lógico, y después se puede volver a anotar", () => {
    const r = almacen.sinSemana(base(), W, ctx.ahora);
    expect(r.sessions).toHaveLength(2);
    expect(r.sessions.find((s) => s.weekKey === W).deletedAt).toBe(ctx.ahora);
    expect(almacen.sinSemana(r, W, "2026-07-15T00:00:00.000Z")).toBe(r); // no cambia la fecha del borrado
    const otra = almacen.conPeso(r, ctx, EJ, 0, "30");
    expect(serie(otra, 0).weight).toBe(30);
    expect(serie(otra, 0).completed).toBe(false);
  });
});

describe("el gesto del tracker, extremo a extremo", () => {
  // Tocar un círculo = "he hecho hasta aquí"; volver a tocarlo = "no he hecho nada de aquí".
  it("tocar la serie 2 marca las tres primeras; volver a tocarla las desmarca", () => {
    let e = estadoDe(mapa());
    expect(almacen.completasHasta(ej(e), 2)).toBe(false);
    e = almacen.conSeriesMarcadasHasta(e, ctx, EJ, 2);
    expect(ej(e).sets.map((s) => s.completed)).toEqual([true, true, true, false]);

    expect(almacen.completasHasta(ej(e), 2)).toBe(true); // ahora el toque desmarca
    e = almacen.sinSeriesDesde(e, ctx, EJ, 2);
    expect(serie(e, 1).completed).toBe(true); // las de antes se quedan
    expect(serie(e, 2).completed).toBe(false);
  });

  it("al marcar la última serie del día la sesión queda completada, y al desmarcar deja de estarlo", () => {
    let e = estadoDe(soloUno(2));
    e = almacen.conSeriesMarcadasHasta(e, ctx, EJ, 0);
    expect(vista(e).sesion).toMatchObject({ status: "in_progress", completedAt: null });
    e = almacen.conSeriesMarcadasHasta(e, ctx, EJ, 1);
    expect(vista(e).sesion).toMatchObject({ status: "completed", completedAt: ctx.ahora });
    e = almacen.sinSeriesDesde(e, ctx, EJ, 1);
    expect(vista(e).sesion).toMatchObject({ status: "in_progress", completedAt: null });
  });
});

describe("derivados: la capa es el único punto de importación", () => {
  it("expone progreso, volumen, 1RM, racha, índice y progresión", () => {
    const e = almacen.conEjercicioCompleto(base(soloUno(2)), ctx, EJ);
    expect(almacen.progresoDeDia(vista(e))).toEqual({ total: 2, hechas: 2, pct: 100 });
    expect(almacen.diaCompletado(vista(e))).toBe(true);
    expect(almacen.volumenDeDia(vista(e))).toEqual({ kg: 60 * 10 + 62.5 * 10, estimado: true });
    expect(almacen.estimacion1RM(ej(e))).toBeCloseTo(62.5 * (1 + 10 / 30));
    expect(almacen.indiceMaxPesos(e)[W][EJ]).toBe(62.5);
    expect(almacen.maxPesoDe(almacen.indiceMaxPesos(e), W, "ej_nada")).toBe(null);
    expect(almacen.progresionDeEjercicio(e, EJ).record.peso).toBe(62.5);
  });

  it("un día de descanso no tiene progreso", () => {
    expect(almacen.progresoDeDia(vista(base(), W, "LUNES"))).toBe(null);
  });

  it("rachaSemanal acepta la semana de referencia y usa la actual si no se pasa", () => {
    expect(almacen.rachaSemanal(estadoDe(mapa()), W)).toBe(0);
    expect(almacen.rachaSemanal(estadoDe(mapa()))).toBe(0);
  });
});

describe("repeticiones reales", () => {
  // Dos series hechas a 60 y 62.5 kg.
  const hechas = () => almacen.conEjercicioCompleto(base(soloUno(2)), ctx, EJ);

  it("sin anotar nada, cuentan las reps de la rutina y la métrica queda ESTIMADA", () => {
    const e = hechas();
    expect(serie(e, 0).reps).toBe(null);
    expect(almacen.repsEfectivas(serie(e, 0))).toEqual({ reps: 10, fuente: "target" });
    expect(almacen.volumenDeDia(vista(e)).estimado).toBe(true);
  });

  it("anotar reps en TODAS las series hace que el volumen sea exacto", () => {
    let e = almacen.conReps(hechas(), ctx, EJ, 0, 8);
    e = almacen.conReps(e, ctx, EJ, 1, 6);
    expect(serie(e, 0).reps).toBe(8);
    expect(almacen.repsEfectivas(serie(e, 0))).toEqual({ reps: 8, fuente: "manual" });
    expect(almacen.volumenDeDia(vista(e))).toEqual({ kg: 60 * 8 + 62.5 * 6, estimado: false });
  });

  it("basta UNA serie sin anotar para que el total siga siendo estimado", () => {
    const e = almacen.conReps(hechas(), ctx, EJ, 0, 8);
    expect(almacen.volumenDeDia(vista(e))).toEqual({ kg: 60 * 8 + 62.5 * 10, estimado: true });
  });

  it("vaciar las reps vuelve a significar \"hice las que tocaban\"", () => {
    const e = almacen.conReps(hechas(), ctx, EJ, 0, 8);
    expect(serie(almacen.conReps(e, ctx, EJ, 0, ""), 0).reps).toBe(null);
  });

  it("ignora valores que no son un número de repeticiones", () => {
    for (const malo of ["", "abc", "0", "-3", null, undefined]) {
      expect(serie(almacen.conReps(hechas(), ctx, EJ, 0, malo), 0).reps).toBe(null);
    }
  });

  it("anotar reps NO toca el peso ni la marca de completada", () => {
    expect(serie(almacen.conReps(hechas(), ctx, EJ, 0, 8), 0)).toMatchObject({ weight: 60, completed: true });
  });

  it("una serie sin marcar no suma volumen aunque tenga reps y peso", () => {
    const e = almacen.conReps(base(soloUno(2)), ctx, EJ, 1, 8); // la serie 1 no está marcada
    expect(almacen.volumenDeDia(vista(e))).toEqual({ kg: 60 * 10, estimado: true }); // solo la serie 0
  });

  it("el 1RM usa las reps de CADA serie: 60x5 y 60x12 no dan lo mismo", () => {
    let e = almacen.conPeso(hechas(), ctx, EJ, 1, "60");
    e = almacen.conReps(e, ctx, EJ, 0, 5);
    e = almacen.conReps(e, ctx, EJ, 1, 12);
    // gana la serie de 12 reps, que estima un 1RM mayor
    expect(almacen.estimacion1RM(ej(e))).toBeCloseTo(60 * (1 + 12 / 30));
  });

  it("sin reps anotadas el 1RM usa el objetivo, y sin pesos no hay 1RM", () => {
    expect(almacen.estimacion1RM(ej(hechas()))).toBeCloseTo(62.5 * (1 + 10 / 30));
    expect(almacen.estimacion1RM(ej(estadoDe(mapa())))).toBe(null);
  });
});

describe("RIR (repeticiones en reserva)", () => {
  const conRir = (v, e = estadoDe(mapa())) => almacen.conRir(e, ctx, EJ, 0, v);

  it("null cuando no se anotó", () => {
    expect(serie(estadoDe(mapa()), 0).rir).toBe(null);
  });

  it("EL CERO CUENTA: significa que llegaste al fallo", () => {
    expect(serie(conRir(0), 0).rir).toBe(0);
    expect(serie(conRir("0"), 0).rir).toBe(0); // tal como llega del campo
  });

  it("acepta el rango 0-10 y descarta lo demás", () => {
    for (const v of [0, 1, 5, 10]) expect(serie(conRir(v), 0).rir).toBe(v);
    for (const v of [-1, 11, 99, "abc", "", null, undefined]) expect(serie(conRir(v), 0).rir).toBe(null);
  });

  it("vaciar el campo lo deja sin anotar", () => {
    const e = conRir(2);
    expect(serie(e, 0).rir).toBe(2);
    expect(serie(conRir("", e), 0).rir).toBe(null);
  });

  it("no muta y no toca peso, reps ni la marca de completada", () => {
    const antes = almacen.conEjercicioCompleto(base(), ctx, EJ);
    const copia = structuredClone(antes);
    const e = conRir(2, antes);
    expect(antes).toEqual(copia);
    expect(serie(e, 0)).toMatchObject({ weight: 60, reps: null, completed: true });
  });

  it("el RIR NO altera el volumen ni el 1RM", () => {
    const sin = almacen.conEjercicioCompleto(base(), ctx, EJ);
    const con = almacen.conRir(conRir(0, sin), ctx, EJ, 1, 3);
    expect(almacen.volumenDeDia(vista(con))).toEqual(almacen.volumenDeDia(vista(sin)));
    expect(almacen.estimacion1RM(ej(con))).toBe(almacen.estimacion1RM(ej(sin)));
  });

  it("sinSemana también se lleva los RIR de esa semana", () => {
    expect(serie(almacen.sinSemana(conRir(2), W, ctx.ahora), 0).rir).toBe(null);
  });
});

describe("duración de la sesión", () => {
  const min = (n) => n * 60000;
  const inicio = Date.parse("2026-07-14T18:00:00.000Z");
  const a = (ms) => ({ ...ctx, ahora: new Date(inicio + ms).toISOString() });
  // Marca una serie más en cada momento.
  const marcando = (...momentos) => momentos.reduce(
    (e, ms, i) => almacen.conSeriesMarcadasHasta(e, a(ms), EJ, i), estadoDe(mapa()));
  const duracion = (e, dia = DIA) => almacen.duracionDeDia(vista(e, W, dia));

  it("mide desde la primera serie marcada hasta la última", () => {
    expect(duracion(marcando(0, min(48)))).toBe(48);
  });

  it("el inicio se fija una vez y no se mueve; el fin sí avanza", () => {
    expect(duracion(marcando(min(10), min(30), min(55)))).toBe(45); // 55 - 10
  });

  it("sin marcas no hay duración", () => {
    expect(duracion(estadoDe(mapa()))).toBe(null);
  });

  it("marcarlo todo de golpe NO inventa una duración", () => {
    expect(duracion(marcando(0, 0))).toBe(null);
    expect(duracion(marcando(0, 30000))).toBe(null); // medio minuto
  });

  it("un lapso absurdo se descarta en vez de mostrarlo", () => {
    expect(duracion(marcando(0, min(660)))).toBe(null);
    expect(duracion(marcando(0, min(almacen.DURACION_MAX_MIN + 1)))).toBe(null);
    expect(duracion(marcando(0, min(almacen.DURACION_MAX_MIN)))).toBe(almacen.DURACION_MAX_MIN);
  });

  it("aguanta marcas corruptas sin romperse", () => {
    for (const v of ["abc", "", null]) {
      const sesion = crearSesion({ workoutDate: "2026-07-14", weekday: DIA, startedAt: v, lastSetAt: v });
      expect(almacen.duracionDeDia({ sesion })).toBe(null);
    }
  });

  it("cada día lleva su propia sesión", () => {
    let e = marcando(0, min(40));
    const jueves = (ms) => ({ ...a(ms), dia: "JUEVES" });
    e = almacen.conSeriesMarcadasHasta(e, jueves(min(1000)), "ej_c", 0);
    e = almacen.conSeriesMarcadasHasta(e, jueves(min(1075)), "ej_c", 1);
    expect(duracion(e)).toBe(40);
    expect(duracion(e, "JUEVES")).toBe(75);
  });

  it("no muta y sinSemana se las lleva", () => {
    const antes = estadoDe(mapa());
    const copia = structuredClone(antes);
    const e = almacen.conSeriesMarcadasHasta(antes, ctx, EJ, 0);
    expect(antes).toEqual(copia);
    expect(duracion(almacen.sinSemana(e, W, ctx.ahora))).toBe(null);
  });

  it("rellenar un día pasado no deja horas; desmarcar y anotar tampoco", () => {
    const pasado = { ...ctx, enVivo: false, fechaHoy: "2026-07-17" };
    const s = vista(almacen.conEjercicioCompleto(estadoDe(soloUno(2)), pasado, EJ)).sesion;
    expect(s).toMatchObject({ status: "completed", startedAt: null, lastSetAt: null, completedAt: null });
    expect(s.exercises[0].sets[0].completedAt).toBe(null);
    const e = almacen.conPeso(marcando(0, min(20)), a(min(90)), EJ, 0, "50");
    expect(duracion(almacen.sinSeriesDesde(e, a(min(95)), EJ, 1))).toBe(20);
  });
});

describe("series de calentamiento", () => {
  // 3 series: la primera es calentamiento (20 kg), las otras dos de trabajo (60 y 62.5).
  const con = (calentamiento, primera = "20") => {
    let e = estadoDe(soloUno(3, { calentamiento }));
    [primera, "60", "62.5"].forEach((p, i) => { e = almacen.conPeso(e, ctx, EJ, i, p); });
    return almacen.conEjercicioCompleto(e, ctx, EJ);
  };

  it("son SIEMPRE las primeras series", () => {
    expect(ej(con(1)).sets.map((s) => s.setType)).toEqual(["warmup", "working", "working"]);
    expect(ej(con(1)).warmupSets).toBe(1);
  });

  it("el calentamiento NO cuenta como volumen", () => {
    expect(almacen.volumenDeDia(vista(con(1)))).toEqual({ kg: 60 * 10 + 62.5 * 10, estimado: true });
    // Sin marcarlo como calentamiento, los 20 kg sí entrarían:
    expect(almacen.volumenDeDia(vista(con(0))).kg).toBe(20 * 10 + 60 * 10 + 62.5 * 10);
  });

  it("el 1RM se estima solo con las series de trabajo", () => {
    expect(almacen.estimacion1RM(ej(con(1)))).toBeCloseTo(62.5 * (1 + 10 / 30));
    // Ni siquiera un calentamiento muy pesado cuenta.
    expect(almacen.estimacion1RM(ej(con(1, "999")))).toBeCloseTo(62.5 * (1 + 10 / 30));
    expect(almacen.estimacion1RM(ej(con(0, "999")))).toBeCloseTo(999 * (1 + 10 / 30));
  });

  it("NO afecta a récords ni sparklines: el máximo lo pone la serie de trabajo", () => {
    expect(almacen.indiceMaxPesos(con(1))[W][EJ]).toBe(62.5);
  });

  it("el progreso del día sigue contando las series de calentamiento (hay que hacerlas)", () => {
    expect(almacen.progresoDeDia(vista(con(1)))).toEqual({ total: 3, hechas: 3, pct: 100 });
  });

  it("valores inválidos o excesivos se tratan como 0 o se recortan", () => {
    const n = (warmupSets) => almacen.seriesCalentamiento({ targetSets: 3, warmupSets });
    expect([undefined, 0, -2, "abc"].map(n)).toEqual([0, 0, 0, 0]);
    expect(n(99)).toBe(3); // recortado
  });

  it("un ejercicio sin la propiedad se comporta exactamente como antes", () => {
    expect(almacen.volumenDeDia(vista(con(undefined))).kg).toBe(20 * 10 + 60 * 10 + 62.5 * 10);
  });
});

describe("el historial se lee como fue", () => {
  it("un ejercicio con series sueltas borradas o añadidas no confunde pesos entre semanas", () => {
    const e = base();
    const siguiente = addDiasKey(W, 7);
    expect(ej(e, siguiente).sets.map((s) => s.pesoAnterior)).toEqual([60, 62.5, null, null]);
  });
});
