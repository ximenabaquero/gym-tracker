import { describe, it, expect, beforeEach } from "vitest";
import * as almacen from "../../utils/almacen.js";
import { ctxDe, estadoConPesos } from "../../utils/estado.testutil.js";
import { estadoInicial, normalizarEstado, rutinaActiva } from "../../utils/esquemaV2.js";
import { RUTINA_DEFAULT } from "../../constants/rutina.js";
import { CLAVE_ESTADO, CLAVE_PRE_SYNC } from "../../utils/persistenciaV2.js";
import { conCopiaEncima, conFechasCrecientes } from "./cambios.js";
import { peekOutbox } from "./outbox.js";
import { CLAVE_CUENTA, claveCursor, crearSincronizador } from "./sincronizador.js";
import { crearServidor, crearStorage, USER } from "./supabaseSimulado.js";

const W = "2026-07-06";
const OTRA = "bbbbbbbb-0000-4000-8000-000000000002";
let servidor;
beforeEach(() => { servidor = crearServidor(); });

// Una app como useEstado: cada cambio de estado se escribe y después se observa.
function crearApp(inicial, { storage = crearStorage(), disco = { estado: inicial } } = {}) {
  let estado = inicial, guardado = true, agrupada = null;
  const poner = (nuevo) => {
    if (nuevo === estado) return;
    estado = nuevo;
    if (guardado) disco.estado = nuevo;
    a.sinc.observar(nuevo);
  };
  const a = {
    storage, disco,
    get estado() { return estado; },
    sinEspacio(si) { guardado = !si; },
    editar: (fn) => poner(conFechasCrecientes(estado, fn(estado))),
    // Una edición que React aplica en el mismo render que la mezcla: nadie ve el paso intermedio.
    editarAlMezclar: (fn) => { agrupada = fn; },
    peso: (semana, valor, ahora = "2026-07-15T00:00:00.000Z", i = 0) =>
      a.editar((e) => almacen.conPeso(e, ctxDe(semana, "MARTES", { ahora }), "ej_a", i, valor)),
    leer: (semana = W, i = 0) => almacen.sesionDe(estado, semana, "MARTES")?.exercises[0].sets[i].weight,
    sincronizar: (quien = USER) => a.sinc.sincronizar(servidor, quien),
    pendientes: () => peekOutbox(storage).length,
    sinc: null,
  };
  a.sinc = crearSincronizador({
    getEstado: () => estado,
    // React puede invocar dos veces lo que se le pasa a setState.
    aplicar: (fn) => {
      const antes = agrupada ? agrupada(estado) : estado;
      agrupada = null;
      fn(antes);
      poner(fn(antes));
    },
    guardado: () => guardado,
  }, { storage, estadoGuardado: disco.estado, sleep: async () => {}, isOnline: () => true });
  return a;
}
const historial = () => normalizarEstado(estadoConPesos({ [W]: { ej_a: [60, 60] } }, { hechas: true }));
const instalado = () => normalizarEstado(estadoInicial(RUTINA_DEFAULT));

describe("crearSincronizador", () => {
  it("la primera vez sube todo con su resumen; otro teléfono lo recibe entero", async () => {
    const a = crearApp(historial());
    expect(await a.sincronizar()).toMatchObject({ ok: true });
    expect(a.pendientes()).toBe(0);
    expect(servidor.resumenes.get(W)).toMatchObject({ user_id: USER, volume_kg: 1200 });

    const b = crearApp(instalado());
    await b.sincronizar();
    expect(b.leer()).toBe(60);
    expect(rutinaActiva(b.estado).id).toBe(rutinaActiva(a.estado).id);
  });

  it("después sube solo lo editado, y no devuelve lo que acaba de llegar", async () => {
    const [a, b] = [crearApp(historial()), crearApp(instalado())];
    await a.sincronizar(); await b.sincronizar(); await a.sincronizar(); await b.sincronizar();
    a.peso(W, "65");
    expect(a.pendientes()).toBe(1);
    await a.sincronizar();
    servidor.peticiones.length = 0;
    await b.sincronizar();
    expect(b.leer()).toBe(65);
    expect(b.pendientes()).toBe(0);
    expect(servidor.peticiones.filter((p) => p.metodo === "upsert")).toEqual([]);
  });

  it("lo editado sin conexión espera en la cola, y sobrevive a cerrar la app", async () => {
    const a = crearApp(historial());
    await a.sincronizar();
    servidor.averia = () => "sinRed";
    a.peso(W, "70");
    expect(await a.sincronizar()).toMatchObject({ ok: false, reason: "network" });
    servidor.averia = () => undefined;
    const reabierta = crearApp(a.disco.estado, a);
    expect(await reabierta.sincronizar()).toMatchObject({ ok: true, pending: 0 });
    const b = crearApp(instalado());
    await b.sincronizar();
    expect(b.leer()).toBe(70);
  });

  it("lo que cambia al abrir la app (cerrar la sesión de ayer) también se sube", async () => {
    const a = crearApp(historial());
    await a.sincronizar();
    const alAbrir = { ...a.estado, sessions: a.estado.sessions.map((s) => ({ ...s, notes: "x", updatedAt: "2026-07-16T00:00:00.000Z" })) };
    const reabierta = crearApp(alAbrir, a); // en disco sigue el de antes
    expect(reabierta.sinc.observar(alAbrir)).toBe(true);
    expect(reabierta.pendientes()).toBe(1);
  });

  it("una edición justo antes de mezclar no se queda sin subir", async () => {
    const [a, b] = [crearApp(historial()), crearApp(instalado())];
    await a.sincronizar(); await b.sincronizar(); await a.sincronizar();
    b.peso(W, "80", "2026-07-15T00:00:00.000Z", 1);
    await b.sincronizar();
    servidor.averia = ({ metodo, tabla }) => { // llega mientras `a` descarga
      if (metodo === "select" && tabla === "gym_workout_sets" && a.leer() === 60) a.peso(W, "61");
    };
    await a.sincronizar();
    servidor.averia = () => undefined;
    await a.sincronizar(); await b.sincronizar();
    expect([a.leer(), a.leer(W, 1), b.leer(), b.leer(W, 1)]).toEqual([61, 80, 61, 80]);
  });

  it("una edición agrupada con la mezcla en el mismo render también se sube", async () => {
    const [a, b] = [crearApp(historial()), crearApp(instalado())];
    await a.sincronizar(); await b.sincronizar(); await a.sincronizar();
    b.peso(W, "80", "2026-07-15T00:00:00.000Z", 1);
    await b.sincronizar();
    a.editarAlMezclar((e) => almacen.conPeso(e, ctxDe(W, "MARTES", { ahora: "2026-07-15T01:00:00.000Z" }), "ej_a", 0, "61"));
    await a.sincronizar(); await b.sincronizar();
    expect([a.leer(), a.leer(W, 1), b.leer(), b.leer(W, 1)]).toEqual([61, 80, 61, 80]);
  });

  it("lo que se edita cuando la subida ya terminaba va en la siguiente", async () => {
    const a = crearApp(historial());
    let segunda = null;
    const guardar = servidor.resumenes.set.bind(servidor.resumenes);
    servidor.resumenes.set = (k, v) => {
      if (!segunda) { a.peso(W, "66"); segunda = a.sincronizar(); }
      return guardar(k, v);
    };
    await a.sincronizar();
    expect(a.pendientes()).toBe(1);
    await segunda;
    expect(a.pendientes()).toBe(0);
  });

  it("con el reloj atrasado, la edición llega igual a los demás", async () => {
    const [a, b] = [crearApp(historial()), crearApp(instalado())];
    await a.sincronizar(); await b.sincronizar();
    b.peso(W, "90", "2020-01-01T00:00:00.000Z");
    await b.sincronizar(); await a.sincronizar();
    expect([a.leer(), b.leer()]).toEqual([90, 90]);
  });

  it("el mismo día anotado en dos teléfonos queda en una sola sesión en los dos", async () => {
    const [a, b] = [crearApp(historial()), crearApp(instalado())];
    await a.sincronizar(); await b.sincronizar();
    const HOY = "2026-07-13";
    a.peso(HOY, "62", "2026-07-14T10:00:00.000Z", 0);
    b.peso(HOY, "64", "2026-07-14T11:00:00.000Z", 1);
    for (const d of [a, b, a, b]) await d.sincronizar();
    for (const d of [a, b]) {
      expect([d.leer(HOY, 0), d.leer(HOY, 1)]).toEqual([62, 64]);
      expect(d.estado.sessions.filter((s) => s.weekKey === HOY && !s.deletedAt)).toHaveLength(1);
      expect(d.pendientes()).toBe(0);
    }
    expect(a.estado.sessions).toEqual(b.estado.sessions);
  });

  it("no mezcla el historial de una cuenta en otra sin permiso", async () => {
    const a = crearApp(historial());
    await a.sincronizar();
    servidor.peticiones.length = 0;
    expect(await a.sincronizar(OTRA)).toMatchObject({ ok: false, reason: "other-account" });
    expect(servidor.peticiones).toEqual([]);

    const deUna = servidor;
    servidor = crearServidor(); // el simulado no separa cuentas
    a.sinc.cambiarDeCuenta(OTRA);
    expect(await a.sincronizar(OTRA)).toMatchObject({ ok: true });
    expect(servidor.filas("gym_workout_sessions")).toHaveLength(deUna.filas("gym_workout_sessions").length);
    expect(a.storage.getItem(CLAVE_CUENTA)).toBe(OTRA);
  });

  it("antes de la primera mezcla guarda una copia de lo que había, y solo entonces", async () => {
    const a = crearApp(historial());
    a.storage.setItem(CLAVE_ESTADO, "lo de antes");
    await a.sincronizar();
    const copia = a.storage.getItem(CLAVE_PRE_SYNC);
    expect(JSON.parse(copia).estado).toBe("lo de antes");
    a.storage.setItem(CLAVE_ESTADO, "lo de después");
    await a.sincronizar();
    expect(a.storage.getItem(CLAVE_PRE_SYNC)).toBe(copia);

    const nuevo = crearApp(instalado()); // sin entrenamientos no hay nada que guardar
    nuevo.storage.setItem(CLAVE_ESTADO, "plantilla");
    await nuevo.sincronizar();
    expect(nuevo.storage.getItem(CLAVE_PRE_SYNC)).toBeNull();
  });

  it("mientras se edita la rutina no mezcla, y después no se ha perdido nada", async () => {
    const [a, b] = [crearApp(historial()), crearApp(instalado())];
    await a.sincronizar(); await b.sincronizar();
    a.peso(W, "65"); await a.sincronizar();
    b.sinc.pausar(true);
    expect(await b.sincronizar()).toMatchObject({ ok: false, reason: "busy" });
    expect(b.leer()).toBe(60);
    b.sinc.pausar(false);
    await b.sincronizar();
    expect(b.leer()).toBe(65);
  });

  it("si lo que llega no cabe en el teléfono, lo dice y lo vuelve a bajar", async () => {
    const [a, b] = [crearApp(historial()), crearApp(instalado())];
    await a.sincronizar();
    b.sinEspacio(true);
    expect(await b.sincronizar()).toMatchObject({ ok: false, reason: "storage" });
    expect(b.storage.getItem(claveCursor(USER))).toBeNull();
    const reabierta = crearApp(b.disco.estado, b);
    await reabierta.sincronizar();
    expect(reabierta.leer()).toBe(60);
  });

  it("con dos pestañas, lo que descarga una no se le pasa a la otra", async () => {
    const [a, x] = [crearApp(historial()), crearApp(instalado())];
    await a.sincronizar(); await x.sincronizar(); await x.sincronizar();
    const y = crearApp(x.estado, x); // segunda pestaña: mismo almacenamiento
    await y.sincronizar();
    a.peso(W, "65"); await a.sincronizar();
    await x.sincronizar(); // la baja x y avanza el cursor guardado
    await y.sincronizar();
    expect(y.leer()).toBe(65);
    // Y si y escribe la última sin haberla bajado, el cursor guardado es el suyo.
    a.peso(W, "67"); await a.sincronizar(); await x.sincronizar();
    y.peso("2026-07-13", "50", "2026-07-15T10:00:00.000Z");
    const reabierta = crearApp(y.disco.estado, y);
    await reabierta.sincronizar();
    expect(reabierta.leer()).toBe(67);
  });

  it("restaurar una copia llega a los demás, sin perder los entrenos posteriores", async () => {
    const [a, b] = [crearApp(historial()), crearApp(instalado())];
    await a.sincronizar(); await b.sincronizar();
    const copia = structuredClone(a.estado);
    a.editar((e) => almacen.sinSemana(e, W, "2026-07-15T00:00:00.000Z"));
    a.peso("2026-07-13", "75");
    await a.sincronizar(); await b.sincronizar();
    expect(b.leer()).toBeUndefined();
    a.editar((e) => conCopiaEncima(e, copia));
    await a.sincronizar(); await b.sincronizar();
    for (const d of [a, b]) expect([d.leer(), d.leer("2026-07-13")]).toEqual([60, 75]);
  });

  it("una sola a la vez, y la que llega durante otra se hace después", async () => {
    const a = crearApp(historial());
    const primera = a.sincronizar();
    const [segunda, tercera] = [a.sincronizar(), a.sincronizar()];
    expect(segunda).toBe(tercera);
    a.peso(W, "66");
    await Promise.all([primera, segunda]);
    expect(servidor.filas("gym_workout_sets").map((f) => Number(f.weight))).toContain(66);
    expect(a.pendientes()).toBe(0);
  });

  it("una fila que el servidor no admite no impide el resumen semanal", async () => {
    const a = crearApp(historial());
    a.editar((e) => ({ ...e, sessions: [...e.sessions, { ...e.sessions[0], id: "no-es-uuid", weekKey: "2026-07-13", workoutDate: "2026-07-14" }] }));
    expect(await a.sincronizar()).toMatchObject({ ok: false, reason: null });
    expect(servidor.resumenes.has(W)).toBe(true);
  });
});
