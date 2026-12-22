import { describe, it, expect, afterEach, vi } from "vitest";
import { guardarEnLocal } from "./useLocalStorage.js";

afterEach(() => vi.unstubAllGlobals());

describe("guardarEnLocal", () => {
  it("guarda y confirma", () => {
    const setItem = vi.fn();
    vi.stubGlobal("localStorage", { setItem });
    expect(guardarEnLocal("a", { x: 1 })).toBe(true);
    expect(guardarEnLocal("b", "dark", true)).toBe(true);
    expect(setItem.mock.calls).toEqual([["a", '{"x":1}'], ["b", "dark"]]);
  });

  it("con el almacenamiento lleno lo dice en vez de callárselo", () => {
    vi.stubGlobal("localStorage", { setItem() { throw new DOMException("lleno", "QuotaExceededError"); } });
    expect(guardarEnLocal("a", {})).toBe(false);
  });
});
