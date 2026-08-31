import { describe, it, expect } from "vitest";
import * as almacen from "./almacen.js";
import { claveRegistro, claveNota } from "./registros.js";

const W = "2026-07-13";
const W_ANT = "2026-07-06";
const EJ = "ej_a";

const datosBase = () => ({
  [claveRegistro(W, EJ, 0, "peso")]: "60",
  [claveRegistro(W, EJ, 0, "check")]: true,
  [claveRegistro(W, EJ, 1, "peso")]: "62.5",
  [claveRegistro(W_ANT, EJ, 0, "peso")]: "55",
  [claveNota(W, "MARTES")]: "buen día",
  [claveRegistro(W_ANT, "ej_otro", 0, "peso")]: "40",
});

describe("lecturas", () => {
  const d = datosBase();

  it("pesoDeSerie devuelve el peso o cadena vacía", () => {
    expect(almacen.pesoDeSerie(d, W, EJ, 0)).toBe("60");
    expect(almacen.pesoDeSerie(d, W, EJ, 2)).toBe("");
  });

  it("pesoDeLaSemanaAnterior mira exactamente 7 días atrás", () => {
    expect(almacen.pesoDeLaSemanaAnterior(d, W, EJ, 0)).toBe("55");
    expect(almacen.pesoDeLaSemanaAnterior(d, W, EJ, 1)).toBe(null);
    expect(almacen.pesoDeLaSemanaAnterior(d, W_ANT, EJ, 0)).toBe(null);
  });

  it("serieCompletada distingue marcada de solo-con-peso", () => {
    expect(almacen.serieCompletada(d, W, EJ, 0)).toBe(true);
    expect(almacen.serieCompletada(d, W, EJ, 1)).toBe(false); // tiene peso pero no check
  });

  it("completasHasta exige TODAS las anteriores, no solo la tocada", () => {
    expect(almacen.completasHasta(d, W, EJ, 0)).toBe(true);
    expect(almacen.completasHasta(d, W, EJ, 1)).toBe(false);
    const conHueco = { ...d, [claveRegistro(W, EJ, 2, "check")]: true }; // 0 y 2, falta 1
    expect(almacen.completasHasta(conHueco, W, EJ, 2)).toBe(false);
  });

  it("notaDeDia devuelve la nota o cadena vacía", () => {
    expect(almacen.notaDeDia(d, W, "MARTES")).toBe("buen día");
    expect(almacen.notaDeDia(d, W, "JUEVES")).toBe("");
  });
});

describe("escrituras: no mutan y son precisas", () => {
  it("ninguna escritura toca el objeto que recibe", () => {
    const d = datosBase();
    const copia = JSON.parse(JSON.stringify(d));
    almacen.conPeso(d, W, EJ, 0, "70");
    almacen.conSeriesMarcadasHasta(d, W, EJ, 2, 4);
    almacen.sinSeriesDesde(d, W, EJ, 0, 4);
    almacen.conEjercicioCompleto(d, W, EJ, 4);
    almacen.sinEjercicio(d, W, EJ, 4);
    almacen.conNota(d, W, "MARTES", "otra");
    almacen.sinSemana(d, W);
    almacen.conPesoPropagado(d, W, EJ, 0, 4, "70");
    expect(d).toEqual(copia);
  });

  it("conPeso escribe, y un valor vacío BORRA la clave", () => {
    const d = datosBase();
    expect(almacen.conPeso(d, W, EJ, 0, "70")[claveRegistro(W, EJ, 0, "peso")]).toBe("70");
    expect(claveRegistro(W, EJ, 0, "peso") in almacen.conPeso(d, W, EJ, 0, "")).toBe(false);
  });

  it("conPesoPropagado solo toca las series POSTERIORES", () => {
    const r = almacen.conPesoPropagado(datosBase(), W, EJ, 0, 4, "70");
    expect(r[claveRegistro(W, EJ, 0, "peso")]).toBe("60"); // la de origen no cambia
    expect(r[claveRegistro(W, EJ, 1, "peso")]).toBe("70");
    expect(r[claveRegistro(W, EJ, 3, "peso")]).toBe("70");
  });

  it("conSeriesMarcadasHasta marca hasta ahí y DESMARCA lo de después", () => {
    const previo = { ...datosBase(), [claveRegistro(W, EJ, 3, "check")]: true };
    const r = almacen.conSeriesMarcadasHasta(previo, W, EJ, 1, 4);
    expect(almacen.serieCompletada(r, W, EJ, 0)).toBe(true);
    expect(almacen.serieCompletada(r, W, EJ, 1)).toBe(true);
    expect(almacen.serieCompletada(r, W, EJ, 2)).toBe(false);
    expect(almacen.serieCompletada(r, W, EJ, 3)).toBe(false); // se desmarcó
  });

  it("marcar y desmarcar NO borra los pesos anotados", () => {
    const d = datosBase();
    const marcado = almacen.conSeriesMarcadasHasta(d, W, EJ, 2, 4);
    const desmarcado = almacen.sinSeriesDesde(marcado, W, EJ, 0, 4);
    expect(almacen.pesoDeSerie(desmarcado, W, EJ, 0)).toBe("60");
    expect(almacen.pesoDeSerie(desmarcado, W, EJ, 1)).toBe("62.5");
  });

  it("conEjercicioCompleto / sinEjercicio son inversas entre sí", () => {
    const d = datosBase();
    const completo = almacen.conEjercicioCompleto(d, W, EJ, 4);
    for (let s = 0; s < 4; s++) expect(almacen.serieCompletada(completo, W, EJ, s)).toBe(true);
    const vacio = almacen.sinEjercicio(completo, W, EJ, 4);
    for (let s = 0; s < 4; s++) expect(almacen.serieCompletada(vacio, W, EJ, s)).toBe(false);
  });

  it("sinSemana borra solo esa semana y deja el resto intacto", () => {
    const r = almacen.sinSemana(datosBase(), W);
    expect(Object.keys(r).every((k) => !k.startsWith(W + "_"))).toBe(true);
    expect(r[claveRegistro(W_ANT, EJ, 0, "peso")]).toBe("55");
    expect(r[claveRegistro(W_ANT, "ej_otro", 0, "peso")]).toBe("40");
  });

  it("sinSemana no se lleva por delante una semana que empiece igual", () => {
    // "2026-07-1" es prefijo de "2026-07-13": el guion bajo final lo evita.
    const d = { [claveRegistro(W, EJ, 0, "peso")]: "60", "2026-07-1_ej_a_0_peso": "99" };
    const r = almacen.sinSemana(d, W);
    expect(r["2026-07-1_ej_a_0_peso"]).toBe("99");
  });
});

describe("el gesto del tracker, extremo a extremo", () => {
  // Tocar un círculo = "he hecho hasta aquí"; volver a tocarlo = "no he hecho nada de aquí".
  it("tocar la serie 2 marca las tres primeras; volver a tocarla las desmarca", () => {
    let d = {};
    expect(almacen.completasHasta(d, W, EJ, 2)).toBe(false);
    d = almacen.conSeriesMarcadasHasta(d, W, EJ, 2, 4);
    expect([0, 1, 2].every((s) => almacen.serieCompletada(d, W, EJ, s))).toBe(true);

    expect(almacen.completasHasta(d, W, EJ, 2)).toBe(true); // ahora el toque desmarca
    d = almacen.sinSeriesDesde(d, W, EJ, 2, 4);
    expect(almacen.serieCompletada(d, W, EJ, 1)).toBe(true);  // las de antes se quedan
    expect(almacen.serieCompletada(d, W, EJ, 2)).toBe(false);
  });
});

describe("derivados: la capa es el único punto de importación", () => {
  const rutina = {
    MARTES: { label: "Lower", color: "#f00", ejercicios: [{ id: EJ, nombre: "Hip Thrust", series: 2, reps: 10 }] },
  };

  it("expone progreso, volumen, 1RM, racha, índice y progresión", () => {
    const d = almacen.conEjercicioCompleto(datosBase(), W, EJ, 2);
    expect(almacen.progresoDeDia(d, W, "MARTES", rutina)).toEqual({ total: 2, hechas: 2, pct: 100 });
    expect(almacen.diaCompletado(d, W, "MARTES", rutina)).toBe(true);
    expect(almacen.volumenDeDia(d, W, "MARTES", rutina)).toEqual({ kg: 60 * 10 + 62.5 * 10, estimado: true });
    expect(almacen.estimacion1RM(d, W, EJ, 2, 10)).toBeCloseTo(62.5 * (1 + 10 / 30));
    expect(almacen.indiceMaxPesos(d)[W][EJ]).toBe(62.5);
    expect(almacen.progresionDeEjercicio(d, EJ).record.peso).toBe(62.5);
  });

  it("rachaSemanal acepta la semana de referencia y usa la actual si no se pasa", () => {
    expect(typeof almacen.rachaSemanal({}, rutina, W)).toBe("number");
    expect(typeof almacen.rachaSemanal({}, rutina)).toBe("number");
  });
});

describe("repeticiones reales", () => {
  const rutina = {
    MARTES: { label: "Lower", color: "#f00", ejercicios: [{ id: EJ, nombre: "Hip Thrust", series: 2, reps: 10 }] },
  };
  // Dos series hechas a 60 y 62.5 kg.
  const hechas = () => almacen.conEjercicioCompleto(datosBase(), W, EJ, 2);

  it("sin anotar nada, cuentan las reps de la rutina y la métrica queda ESTIMADA", () => {
    const d = hechas();
    expect(almacen.repsDeSerie(d, W, EJ, 0)).toBe(null);
    expect(almacen.repsEfectivas(d, W, EJ, 0, 10)).toEqual({ reps: 10, fuente: "target" });
    expect(almacen.volumenDeDia(d, W, "MARTES", rutina).estimado).toBe(true);
  });

  it("anotar reps en TODAS las series hace que el volumen sea exacto", () => {
    let d = hechas();
    d = almacen.conReps(d, W, EJ, 0, 8);
    d = almacen.conReps(d, W, EJ, 1, 6);
    expect(almacen.repsDeSerie(d, W, EJ, 0)).toBe(8);
    expect(almacen.repsEfectivas(d, W, EJ, 0, 10)).toEqual({ reps: 8, fuente: "manual" });
    expect(almacen.volumenDeDia(d, W, "MARTES", rutina)).toEqual({ kg: 60 * 8 + 62.5 * 6, estimado: false });
  });

  it("basta UNA serie sin anotar para que el total siga siendo estimado", () => {
    const d = almacen.conReps(hechas(), W, EJ, 0, 8);
    const vol = almacen.volumenDeDia(d, W, "MARTES", rutina);
    expect(vol).toEqual({ kg: 60 * 8 + 62.5 * 10, estimado: true });
  });

  it("vaciar las reps vuelve a significar \"hice las que tocaban\"", () => {
    let d = almacen.conReps(hechas(), W, EJ, 0, 8);
    expect(almacen.repsDeSerie(d, W, EJ, 0)).toBe(8);
    d = almacen.conReps(d, W, EJ, 0, "");
    expect(almacen.repsDeSerie(d, W, EJ, 0)).toBe(null);
    expect(claveRegistro(W, EJ, 0, "reps") in d).toBe(false); // no deja basura
  });

  it("ignora valores que no son un número de repeticiones", () => {
    let d = hechas();
    for (const malo of ["", "abc", "0", "-3", null, undefined]) {
      d = almacen.conReps(d, W, EJ, 0, malo);
      expect(almacen.repsDeSerie(d, W, EJ, 0)).toBe(null);
    }
  });

  it("anotar reps NO toca el peso ni la marca de completada", () => {
    const d = almacen.conReps(hechas(), W, EJ, 0, 8);
    expect(almacen.pesoDeSerie(d, W, EJ, 0)).toBe("60");
    expect(almacen.serieCompletada(d, W, EJ, 0)).toBe(true);
  });

  it("una serie sin marcar no suma volumen aunque tenga reps y peso", () => {
    const d = almacen.conReps(datosBase(), W, EJ, 1, 8); // la serie 1 no está marcada
    const vol = almacen.volumenDeDia(d, W, "MARTES", rutina);
    expect(vol).toEqual({ kg: 60 * 10, estimado: true }); // solo la serie 0, con su objetivo
  });

  it("el 1RM usa las reps de CADA serie: 60x5 y 60x12 no dan lo mismo", () => {
    let d = hechas();
    d = almacen.conPeso(d, W, EJ, 0, "60");
    d = almacen.conPeso(d, W, EJ, 1, "60");
    d = almacen.conReps(d, W, EJ, 0, 5);
    d = almacen.conReps(d, W, EJ, 1, 12);
    // gana la serie de 12 reps, que estima un 1RM mayor
    expect(almacen.estimacion1RM(d, W, EJ, 2, 10)).toBeCloseTo(60 * (1 + 12 / 30));
  });

  it("sin reps anotadas el 1RM se comporta como antes (usa el objetivo)", () => {
    const d = hechas();
    expect(almacen.estimacion1RM(d, W, EJ, 2, 10)).toBeCloseTo(62.5 * (1 + 10 / 30));
  });
});

describe("RIR (repeticiones en reserva)", () => {
  it("null cuando no se anotó", () => {
    expect(almacen.rirDeSerie({}, W, EJ, 0)).toBe(null);
  });

  it("EL CERO CUENTA: significa que llegaste al fallo", () => {
    const d = almacen.conRir({}, W, EJ, 0, 0);
    expect(d[claveRegistro(W, EJ, 0, "rir")]).toBe("0");
    expect(almacen.rirDeSerie(d, W, EJ, 0)).toBe(0);
    // Y hay que poder distinguirlo de "no anotado", que es la trampa clásica.
    expect(almacen.rirDeSerie(d, W, EJ, 0)).not.toBe(null);
  });

  it("acepta el rango 0-10 y descarta lo demás", () => {
    for (const v of [0, 1, 5, 10]) {
      expect(almacen.rirDeSerie(almacen.conRir({}, W, EJ, 0, v), W, EJ, 0)).toBe(v);
    }
    for (const v of [-1, 11, 99, "abc", "", null, undefined]) {
      expect(almacen.rirDeSerie(almacen.conRir({}, W, EJ, 0, v), W, EJ, 0)).toBe(null);
    }
  });

  it("vaciar el campo borra la clave sin dejar basura", () => {
    let d = almacen.conRir({}, W, EJ, 0, 2);
    expect(almacen.rirDeSerie(d, W, EJ, 0)).toBe(2);
    d = almacen.conRir(d, W, EJ, 0, "");
    expect(claveRegistro(W, EJ, 0, "rir") in d).toBe(false);
  });

  it("no muta y no toca peso, reps ni la marca de completada", () => {
    const base = almacen.conEjercicioCompleto(datosBase(), W, EJ, 2);
    const copia = JSON.parse(JSON.stringify(base));
    const d = almacen.conRir(base, W, EJ, 0, 2);
    expect(base).toEqual(copia);
    expect(almacen.pesoDeSerie(d, W, EJ, 0)).toBe("60");
    expect(almacen.serieCompletada(d, W, EJ, 0)).toBe(true);
  });

  it("el RIR NO altera el volumen ni el 1RM", () => {
    const rutina = {
      MARTES: { label: "Lower", color: "#f00", ejercicios: [{ id: EJ, nombre: "Hip Thrust", series: 2, reps: 10 }] },
    };
    const sin = almacen.conEjercicioCompleto(datosBase(), W, EJ, 2);
    const con = almacen.conRir(almacen.conRir(sin, W, EJ, 0, 0), W, EJ, 1, 3);
    expect(almacen.volumenDeDia(con, W, "MARTES", rutina)).toEqual(almacen.volumenDeDia(sin, W, "MARTES", rutina));
    expect(almacen.estimacion1RM(con, W, EJ, 2, 10)).toBe(almacen.estimacion1RM(sin, W, EJ, 2, 10));
  });

  it("sinSemana también se lleva los RIR de esa semana", () => {
    const d = almacen.conRir({}, W, EJ, 0, 2);
    expect(almacen.rirDeSerie(almacen.sinSemana(d, W), W, EJ, 0)).toBe(null);
  });
});

describe("duración de la sesión", () => {
  const DIA = "MARTES";
  const min = (n) => n * 60000;
  const sesion = (desdeMs, hastaMs) => {
    let d = almacen.conMarcaDeTiempo({}, W, DIA, desdeMs);
    return almacen.conMarcaDeTiempo(d, W, DIA, hastaMs);
  };

  it("mide desde la primera serie marcada hasta la última", () => {
    expect(almacen.duracionDeDia(sesion(0, min(48)), W, DIA)).toBe(48);
  });

  it("el inicio se fija una vez y no se mueve; el fin sí avanza", () => {
    let d = almacen.conMarcaDeTiempo({}, W, DIA, min(10));
    d = almacen.conMarcaDeTiempo(d, W, DIA, min(30));
    d = almacen.conMarcaDeTiempo(d, W, DIA, min(55));
    expect(almacen.duracionDeDia(d, W, DIA)).toBe(45); // 55 - 10
  });

  it("sin marcas no hay duración", () => {
    expect(almacen.duracionDeDia({}, W, DIA)).toBe(null);
  });

  it("marcarlo todo de golpe NO inventa una duración", () => {
    // Si se marcan todas las series en el mismo instante, no sabemos cuánto duró.
    expect(almacen.duracionDeDia(sesion(0, 0), W, DIA)).toBe(null);
    expect(almacen.duracionDeDia(sesion(0, 30000), W, DIA)).toBe(null); // medio minuto
  });

  it("un lapso absurdo se descarta en vez de mostrarlo", () => {
    // Marcar algo por la mañana y algo más por la noche no es una sesión de 11 h.
    expect(almacen.duracionDeDia(sesion(0, min(660)), W, DIA)).toBe(null);
    expect(almacen.duracionDeDia(sesion(0, min(almacen.DURACION_MAX_MIN + 1)), W, DIA)).toBe(null);
    expect(almacen.duracionDeDia(sesion(0, min(almacen.DURACION_MAX_MIN)), W, DIA)).toBe(almacen.DURACION_MAX_MIN);
  });

  it("aguanta marcas corruptas sin romperse", () => {
    for (const v of ["abc", "", null]) {
      expect(almacen.duracionDeDia({ [`${W}_${DIA}_inicio`]: v, [`${W}_${DIA}_fin`]: v }, W, DIA)).toBe(null);
    }
  });

  it("cada día lleva su propia sesión", () => {
    let d = almacen.conMarcaDeTiempo({}, W, "MARTES", 0);
    d = almacen.conMarcaDeTiempo(d, W, "MARTES", min(40));
    d = almacen.conMarcaDeTiempo(d, W, "JUEVES", min(1000));
    d = almacen.conMarcaDeTiempo(d, W, "JUEVES", min(1075));
    expect(almacen.duracionDeDia(d, W, "MARTES")).toBe(40);
    expect(almacen.duracionDeDia(d, W, "JUEVES")).toBe(75);
  });

  it("no muta y sinSemana se las lleva", () => {
    const base = { [`${W}_ej_a_0_peso`]: "60" };
    const copia = { ...base };
    const d = almacen.conMarcaDeTiempo(base, W, DIA, 0);
    expect(base).toEqual(copia);
    expect(almacen.duracionDeDia(almacen.sinSemana(d, W), W, DIA)).toBe(null);
  });
});

describe("series de calentamiento", () => {
  // 3 series: la primera es calentamiento (20 kg), las otras dos de trabajo (60 y 62.5).
  const ejercicio = { id: EJ, nombre: "Hip Thrust", series: 3, reps: 10, calentamiento: 1 };
  const rutina = { MARTES: { label: "Lower", color: "#f00", ejercicios: [ejercicio] } };
  const datos = {
    [claveRegistro(W, EJ, 0, "peso")]: "20", [claveRegistro(W, EJ, 0, "check")]: true,
    [claveRegistro(W, EJ, 1, "peso")]: "60", [claveRegistro(W, EJ, 1, "check")]: true,
    [claveRegistro(W, EJ, 2, "peso")]: "62.5", [claveRegistro(W, EJ, 2, "check")]: true,
  };

  it("son SIEMPRE las primeras series", () => {
    expect(almacen.esCalentamiento(ejercicio, 0)).toBe(true);
    expect(almacen.esCalentamiento(ejercicio, 1)).toBe(false);
    expect(almacen.esCalentamiento(ejercicio, 2)).toBe(false);
  });

  it("el calentamiento NO cuenta como volumen", () => {
    expect(almacen.volumenDeDia(datos, W, "MARTES", rutina)).toEqual({ kg: 60 * 10 + 62.5 * 10, estimado: true });
    // Sin marcarlo como calentamiento, los 20 kg sí entrarían:
    const sinCal = { MARTES: { ...rutina.MARTES, ejercicios: [{ ...ejercicio, calentamiento: 0 }] } };
    expect(almacen.volumenDeDia(datos, W, "MARTES", sinCal).kg).toBe(20 * 10 + 60 * 10 + 62.5 * 10);
  });

  it("el 1RM se estima solo con las series de trabajo", () => {
    expect(almacen.estimacion1RM(datos, W, EJ, 3, 10, 1)).toBeCloseTo(62.5 * (1 + 10 / 30));
    // Si el calentamiento contara, con una serie muy pesada de calentamiento cambiaría.
    const raro = { ...datos, [claveRegistro(W, EJ, 0, "peso")]: "999" };
    expect(almacen.estimacion1RM(raro, W, EJ, 3, 10, 1)).toBeCloseTo(62.5 * (1 + 10 / 30));
    expect(almacen.estimacion1RM(raro, W, EJ, 3, 10, 0)).toBeCloseTo(999 * (1 + 10 / 30));
  });

  it("NO afecta a récords ni sparklines: el máximo lo pone la serie de trabajo", () => {
    expect(almacen.indiceMaxPesos(datos)[W][EJ]).toBe(62.5);
  });

  it("el progreso del día sigue contando las series de calentamiento (hay que hacerlas)", () => {
    expect(almacen.progresoDeDia(datos, W, "MARTES", rutina)).toEqual({ total: 3, hechas: 3, pct: 100 });
  });

  it("valores inválidos o excesivos se tratan como 0 o se recortan", () => {
    expect(almacen.seriesCalentamiento({ series: 3 })).toBe(0);
    expect(almacen.seriesCalentamiento({ series: 3, calentamiento: 0 })).toBe(0);
    expect(almacen.seriesCalentamiento({ series: 3, calentamiento: -2 })).toBe(0);
    expect(almacen.seriesCalentamiento({ series: 3, calentamiento: "abc" })).toBe(0);
    expect(almacen.seriesCalentamiento({ series: 3, calentamiento: 99 })).toBe(3); // recortado
  });

  it("un ejercicio sin la propiedad se comporta exactamente como antes", () => {
    const sin = { MARTES: { label: "L", color: "#f00", ejercicios: [{ id: EJ, nombre: "X", series: 3, reps: 10 }] } };
    expect(almacen.volumenDeDia(datos, W, "MARTES", sin).kg).toBe(20 * 10 + 60 * 10 + 62.5 * 10);
  });
});
