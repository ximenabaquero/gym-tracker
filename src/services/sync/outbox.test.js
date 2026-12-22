import { describe, it, expect } from "vitest";
import { OUTBOX_KEY, enqueueChange, peekOutbox, markSynced, compactOutbox } from "./outbox.js";
import { crearStorage, uuid } from "./supabaseSimulado.js";

const set = (n) => ({ entity: "set", id: uuid(n) });
const resumen = (storage) => peekOutbox(storage).map((e) => `${e.entity}:${e.id?.slice(-2) ?? ""}`);

describe("enqueueChange", () => {
  it("varias ediciones de lo mismo dejan una sola referencia", () => {
    const s = crearStorage();
    enqueueChange(set(1), s);
    enqueueChange([set(2), { entity: "userSettings" }], s);
    const r = enqueueChange(set(1), s);
    expect(r).toEqual({ ok: true, pending: 3, error: null });
    expect(resumen(s)).toEqual(["set:02", "userSettings:", "set:01"]);
  });

  it("sobrevive a cerrar la app: todo está en el almacén", () => {
    const s = crearStorage();
    enqueueChange([set(1), set(2)], s);
    const copia = crearStorage();
    copia.setItem(OUTBOX_KEY, s.getItem(OUTBOX_KEY));
    expect(peekOutbox(copia)).toEqual(peekOutbox(s));
  });

  it("ocupa poco: mil series en menos de 60 KB", () => {
    const s = crearStorage();
    enqueueChange(Array.from({ length: 1000 }, (_, i) => set(i)), s);
    expect(s.getItem(OUTBOX_KEY).length).toBeLessThan(60_000);
  });

  it("rechaza un cambio mal formado en vez de encolar algo que nunca subiría", () => {
    const s = crearStorage();
    expect(() => enqueueChange({ entity: "serie", id: uuid(1) }, s)).toThrow(TypeError);
    expect(() => enqueueChange({ entity: "set" }, s)).toThrow(TypeError);
    expect(peekOutbox(s)).toEqual([]);
  });
});

describe("markSynced", () => {
  it("no quita un cambio que se volvió a editar durante la subida", () => {
    const s = crearStorage();
    enqueueChange([set(1), set(2)], s);
    const subiendo = peekOutbox(s);
    enqueueChange([set(1), set(3)], s); // llega con la subida en marcha
    markSynced(subiendo, s);
    expect(resumen(s)).toEqual(["set:01", "set:03"]);
  });

  it("vaciar la cola no reinicia la numeración", () => {
    const s = crearStorage();
    enqueueChange(set(1), s);
    const viejas = peekOutbox(s);
    markSynced(viejas, s);
    enqueueChange(set(1), s);
    markSynced(viejas, s); // un aviso repetido de la subida anterior
    expect(resumen(s)).toEqual(["set:01"]);
  });
});

describe("compactOutbox", () => {
  it("deja la última referencia de cada elemento en una cola con repetidos", () => {
    const s = crearStorage();
    s.setItem(OUTBOX_KEY, JSON.stringify({ v: 1, n: 5, q: [[1, "set", "a"], [2, "set", "b"], [3, "set", "a"], [4, "set", "a"]] }));
    expect(compactOutbox(s)).toEqual([{ seq: 2, entity: "set", id: "b" }, { seq: 4, entity: "set", id: "a" }]);
    expect(peekOutbox(s)).toHaveLength(2);
  });

  it('"all" absorbe lo anterior, pero no lo que se edita después', () => {
    const s = crearStorage();
    enqueueChange([set(1), { entity: "all" }, set(2)], s);
    expect(resumen(s)).toEqual(["all:", "set:02"]);
  });
});

describe("almacén lleno o dañado", () => {
  it('si la cola no cabe, se reduce a "all" sin perder nada', () => {
    const s = crearStorage({ cuota: 400 });
    let r;
    for (let i = 0; i < 20; i++) r = enqueueChange(set(i), s);
    expect(r.ok).toBe(true);
    expect(resumen(s)[0]).toBe("all:");
    expect(s.getItem(OUTBOX_KEY).length).toBeLessThan(400);
  });

  it("si no cabe nada, avisa y la conserva en memoria hasta que haya sitio", () => {
    const s = crearStorage({ cuota: 5 });
    const r = enqueueChange(set(1), s);
    expect(r.ok).toBe(false);
    expect(r.error.name).toBe("QuotaExceededError");
    expect(resumen(s)).toEqual(["set:01"]);

    s.cuota = 10_000;
    expect(enqueueChange(set(2), s).ok).toBe(true);
    expect(JSON.parse(s.getItem(OUTBOX_KEY)).q).toHaveLength(2);
  });

  it("una cola ilegible se convierte en subirlo todo, no en una cola vacía", () => {
    const s = crearStorage();
    s.setItem(OUTBOX_KEY, "{roto");
    expect(resumen(s)).toEqual(["all:"]);
  });
});
