import { describe, it, expect } from "vitest";
import { recordsHistoricos, recordsAntesDe, recordDeLaSemana, recordsDeLaSemana } from "./records.js";
import { indexarMaxPesos, claveRegistro } from "./registros.js";

const W1 = "2026-07-06";
const W2 = "2026-07-13";
const W3 = "2026-07-20";

// Construye `registros` a partir de {semana: {ejId: [pesos por serie]}}
function registrosDe(mapa) {
  const r = {};
  for (const [semana, ejs] of Object.entries(mapa)) {
    for (const [ejId, pesos] of Object.entries(ejs)) {
      pesos.forEach((p, s) => {
        if (p != null) r[claveRegistro(semana, ejId, s, "peso")] = String(p);
      });
    }
  }
  return r;
}

const indiceDe = (mapa) => indexarMaxPesos(registrosDe(mapa));

describe("recordsHistoricos", () => {
  it("se queda con el mejor peso de cada ejercicio", () => {
    const idx = indiceDe({
      [W1]: { ej_a: [50, 55], ej_b: [20] },
      [W2]: { ej_a: [60, 62.5] },
      [W3]: { ej_a: [60], ej_b: [25] },
    });
    expect(recordsHistoricos(idx)).toEqual({
      ej_a: { peso: 62.5, semana: W2 },
      ej_b: { peso: 25, semana: W3 },
    });
  });

  it("ante un empate se queda con la semana más antigua (cuando se logró)", () => {
    const idx = indiceDe({ [W1]: { ej_a: [60] }, [W3]: { ej_a: [60] } });
    expect(recordsHistoricos(idx).ej_a).toEqual({ peso: 60, semana: W1 });
  });

  it("sin datos devuelve vacío", () => {
    expect(recordsHistoricos({})).toEqual({});
  });
});

describe("recordsAntesDe", () => {
  it("excluye la semana consultada y las posteriores", () => {
    const idx = indiceDe({ [W1]: { ej_a: [50] }, [W2]: { ej_a: [60] }, [W3]: { ej_a: [70] } });
    expect(recordsAntesDe(idx, W2)).toEqual({ ej_a: 50 });
    expect(recordsAntesDe(idx, W3)).toEqual({ ej_a: 60 });
    expect(recordsAntesDe(idx, W1)).toEqual({});
  });
});

describe("recordDeLaSemana", () => {
  const idx = indiceDe({ [W1]: { ej_a: [50] }, [W2]: { ej_a: [60] }, [W3]: { ej_a: [55] } });

  it("detecta el récord cuando se supera la marca anterior", () => {
    expect(recordDeLaSemana(idx, W2, "ej_a", recordsAntesDe(idx, W2))).toEqual({ peso: 60, anterior: 50 });
  });

  it("no hay récord si no se supera", () => {
    expect(recordDeLaSemana(idx, W3, "ej_a", recordsAntesDe(idx, W3))).toBe(null);
  });

  it("igualar la marca NO es récord", () => {
    const i = indiceDe({ [W1]: { ej_a: [60] }, [W2]: { ej_a: [60] } });
    expect(recordDeLaSemana(i, W2, "ej_a", recordsAntesDe(i, W2))).toBe(null);
  });

  it("la primera vez que se registra un ejercicio NO es récord", () => {
    expect(recordDeLaSemana(idx, W1, "ej_a", recordsAntesDe(idx, W1))).toBe(null);
  });

  it("sin peso esa semana devuelve null", () => {
    expect(recordDeLaSemana(idx, W2, "ej_desconocido", recordsAntesDe(idx, W2))).toBe(null);
  });

  it("al mirar una semana pasada se juzga con lo de ENTONCES, no con el futuro", () => {
    // En W2 se levantaron 60 (récord). Que en W3 haya 55 no le quita el récord a W2.
    expect(recordDeLaSemana(idx, W2, "ej_a", recordsAntesDe(idx, W2))).toEqual({ peso: 60, anterior: 50 });
  });
});

describe("recordsDeLaSemana", () => {
  it("lista todos los ejercicios que batieron marca esa semana", () => {
    const idx = indiceDe({
      [W1]: { ej_a: [50], ej_b: [20], ej_c: [10] },
      [W2]: { ej_a: [60], ej_b: [20], ej_c: [12] },
    });
    const r = recordsDeLaSemana(idx, W2).sort((x, y) => x.ejId.localeCompare(y.ejId));
    expect(r).toEqual([
      { ejId: "ej_a", peso: 60, anterior: 50 },
      { ejId: "ej_c", peso: 12, anterior: 10 },
    ]);
  });

  it("la primera semana no genera récords (no había nada que batir)", () => {
    expect(recordsDeLaSemana(indiceDe({ [W1]: { ej_a: [50] } }), W1)).toEqual([]);
  });

  it("una semana sin registros no genera récords", () => {
    expect(recordsDeLaSemana(indiceDe({ [W1]: { ej_a: [50] } }), W3)).toEqual([]);
  });
});

describe("el récord sigue al id, no al nombre", () => {
  it("renombrar o mover de día no pierde el récord", () => {
    // Las claves van por ejId: la rutina no interviene en el cálculo.
    const idx = indiceDe({ [W1]: { ej_a: [50] }, [W2]: { ej_a: [70] } });
    expect(recordsHistoricos(idx).ej_a).toEqual({ peso: 70, semana: W2 });
  });
});
