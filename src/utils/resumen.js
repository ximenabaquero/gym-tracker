// Generación y compartir del resumen semanal.

import { DIAS } from "../constants/rutina.js";
import { progresoDia, volumenDia, calcularStreak, indexarMaxPesos } from "./registros.js";
import { recordsDeLaSemana } from "./records.js";

// Nombre de cada ejercicio por id, para poder nombrar los récords.
function nombresPorId(rutina) {
  const m = {};
  DIAS.forEach((d) => (rutina[d]?.ejercicios || []).forEach((e) => { m[e.id] = e.nombre; }));
  return m;
}

export function generarTextoResumen(registros, rutina, semana, nombre = "XIME") {
  const emojisEstado = { completado: "✅", parcial: "⏳", descanso: "😴" };
  const lineas = DIAS.map((dia) => {
    const prog = progresoDia(registros, semana, dia, rutina);
    const label = rutina[dia]?.label || "";
    const nombre = dia.charAt(0) + dia.slice(1).toLowerCase();
    if (!prog) return `${emojisEstado.descanso} ${nombre.toUpperCase()} – Descanso`;
    const pct = prog.pct;
    const icono = pct === 100 ? emojisEstado.completado : emojisEstado.parcial;
    return `${icono} ${nombre.toUpperCase()} – ${label} (${pct}%)`;
  });

  const volSemana = DIAS.reduce((acc, dia) => {
    const v = volumenDia(registros, semana, dia, rutina);
    return acc + (v || 0);
  }, 0);
  const streak = calcularStreak(registros, rutina);

  // Récords batidos esta semana: lo mejor que se puede contar de un entrenamiento.
  const nombres = nombresPorId(rutina);
  const records = recordsDeLaSemana(indexarMaxPesos(registros), semana)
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
  if (volSemana > 0) texto += `\n💪 Total: ${volSemana.toLocaleString("es")} kg movidos esta semana`;
  return texto;
}

export async function compartirResumen(registros, rutina, semana, mostrarToast, nombre = "XIME") {
  const texto = generarTextoResumen(registros, rutina, semana, nombre);
  if (navigator.share) {
    try { await navigator.share({ title: `${nombre} Gym Tracker`, text: texto }); } catch {}
  } else {
    await navigator.clipboard.writeText(texto);
    mostrarToast("Copiado al portapapeles ✓");
  }
}
