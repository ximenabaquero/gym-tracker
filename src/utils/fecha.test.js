import { describe, it, expect } from "vitest";
import { formatoFechaLocal, parseWeekKey, addDiasKey, getCurrentWeekKey, getWeeksBefore } from "./fecha.js";

describe("formatoFechaLocal", () => {
  it("serializa con padding y calendario local", () => {
    expect(formatoFechaLocal(new Date(2026, 0, 5))).toBe("2026-01-05");
    expect(formatoFechaLocal(new Date(2026, 11, 31))).toBe("2026-12-31");
  });
});

describe("parseWeekKey / addDiasKey", () => {
  it("roundtrip local", () => {
    expect(formatoFechaLocal(parseWeekKey("2026-07-13"))).toBe("2026-07-13");
  });
  it("suma y resta días cruzando mes y año", () => {
    expect(addDiasKey("2026-01-01", -7)).toBe("2025-12-25");
    expect(addDiasKey("2026-02-28", 1)).toBe("2026-03-01");
    expect(addDiasKey("2024-02-28", 1)).toBe("2024-02-29"); // bisiesto
  });
});

describe("getCurrentWeekKey", () => {
  it("un lunes devuelve el mismo lunes", () => {
    expect(getCurrentWeekKey(new Date(2026, 6, 13, 9, 0))).toBe("2026-07-13"); // lun 13-jul-2026
  });
  it("un miércoles devuelve el lunes de esa semana", () => {
    expect(getCurrentWeekKey(new Date(2026, 6, 15, 23, 59))).toBe("2026-07-13");
  });
  it("el domingo pertenece a la semana ANTERIOR (lunes previo)", () => {
    expect(getCurrentWeekKey(new Date(2026, 6, 19, 12, 0))).toBe("2026-07-13"); // dom 19-jul
  });
  it("cruce de año: jueves 1-ene-2026 → lunes 29-dic-2025", () => {
    expect(getCurrentWeekKey(new Date(2026, 0, 1))).toBe("2025-12-29");
  });
  it("es estable a cualquier hora del día (sin efecto de UTC)", () => {
    expect(getCurrentWeekKey(new Date(2026, 6, 13, 0, 0, 1))).toBe("2026-07-13");
    expect(getCurrentWeekKey(new Date(2026, 6, 13, 23, 59, 59))).toBe("2026-07-13");
  });
});

describe("getWeeksBefore", () => {
  it("devuelve n semanas terminando en la base, de vieja a nueva", () => {
    expect(getWeeksBefore("2026-07-13", 3)).toEqual(["2026-06-29", "2026-07-06", "2026-07-13"]);
  });
  it("cruza el año hacia atrás", () => {
    expect(getWeeksBefore("2026-01-05", 2)).toEqual(["2025-12-29", "2026-01-05"]);
  });
});
