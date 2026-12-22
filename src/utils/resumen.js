// Generación y compartir del resumen semanal.

import { DIAS } from "../constants/rutina.js";
import * as almacen from "./almacen.js";
import { fmtVolumen, sumarVolumenes } from "./formato.js";
import { recordsDeLaSemana } from "./records.js";
import { rutinaActiva } from "./esquemaV2.js";

// Nombre de cada ejercicio de la rutina, para poder nombrar los récords.
function nombresPorClave(rutina) {
  return Object.fromEntries((rutina?.days ?? []).flatMap((d) => d.exercises.map((e) => [e.exerciseKey, e.name])));
}

// `semanaActual` es la de hoy (la racha se cuenta hasta ella); `semana`, la que se comparte.
export function generarTextoResumen(estado, semana, nombre = "XIME", semanaActual) {
  const emojisEstado = { completado: "✅", parcial: "⏳", descanso: "😴" };
  const dias = almacen.vistaDeSemana(estado, semana);
  const lineas = DIAS.map((dia) => {
    const prog = almacen.progresoDeDia(dias[dia]);
    if (!prog) return `${emojisEstado.descanso} ${dia} – Descanso`;
    const icono = prog.pct === 100 ? emojisEstado.completado : emojisEstado.parcial;
    return `${icono} ${dia} – ${dias[dia].label} (${prog.pct}%)`;
  });

  const volSemana = sumarVolumenes(DIAS.map((dia) => almacen.volumenDeDia(dias[dia])));
  const streak = almacen.rachaSemanal(estado, semanaActual);

  // Récords batidos esta semana: lo mejor que se puede contar de un entrenamiento.
  const nombres = nombresPorClave(rutinaActiva(estado));
  const records = recordsDeLaSemana(almacen.indiceMaxPesos(estado), semana)
    .filter((r) => nombres[r.ejId]) // sin nombre no se puede contar
    .sort((a, b) => b.peso - a.peso);

  let texto = `${nombre} Gym Tracker 💪\nSemana del ${semana}\n\n${lineas.join("\n")}`;
  if (records.length) {
    texto += `\n\n🏆 ${records.length === 1 ? "Récord nuevo" : "Récords nuevos"}:\n`;
    texto += records
      .map((r) => `   ${nombres[r.ejId]} — ${r.peso} kg (antes ${r.anterior})`)
      .join("\n");
  }
  if (streak > 0) texto += `\n\n🔥 ${streak} ${streak === 1 ? "semana" : "semanas"} consecutivas`;
  if (volSemana) texto += `\n💪 Total: ${fmtVolumen(volSemana)} movidos esta semana`;
  return texto;
}

export async function compartirResumen(estado, semana, mostrarToast, nombre = "XIME", semanaActual) {
  const texto = generarTextoResumen(estado, semana, nombre, semanaActual);
  if (navigator.share) {
    try { await navigator.share({ title: `${nombre} Gym Tracker`, text: texto }); } catch {}
  } else {
    await navigator.clipboard.writeText(texto);
    mostrarToast("Copiado al portapapeles ✓");
  }
}
