// Lógica pura sobre el objeto `registros` (persistido en localStorage).
// Todas las claves de registro tienen la forma:
//   `${semana}_${dia}_${ejercicio}_${serie}_${tipo}`  (tipo: "check" | "peso")
//   `${semana}_${dia}_nota`

import { DIAS } from "../constants/rutina.js";
import { getCurrentWeekKey } from "./fecha.js";

export function claveRegistro(semana, dia, ejercicio, serie, tipo = "check") {
  return `${semana}_${dia}_${ejercicio}_${serie}_${tipo}`;
}

// Formatea un número de peso quitando ceros/decimales innecesarios (22.5 -> "22.5", 20.0 -> "20")
export function fmtPeso(n) {
  const v = Math.round(n * 100) / 100;
  return String(v);
}

export function getMaxPeso(registros, weekKey, ejercicioNombre) {
  let max = null;
  for (const [key, val] of Object.entries(registros)) {
    if (
      key.startsWith(weekKey + "_") &&
      key.includes("_" + ejercicioNombre + "_") &&
      key.endsWith("_peso")
    ) {
      const num = parseFloat(val);
      if (!isNaN(num) && (max === null || num > max)) max = num;
    }
  }
  return max;
}

export function progresoDia(registros, semana, dia, rutina) {
  const ejs = rutina[dia]?.ejercicios || [];
  if (!ejs.length) return null;
  let total = 0, hechas = 0;
  ejs.forEach((e) => {
    for (let s = 0; s < e.series; s++) {
      total++;
      if (registros[claveRegistro(semana, dia, e.nombre, s)]) hechas++;
    }
  });
  return { total, hechas, pct: Math.round((hechas / total) * 100) };
}

export function diaCompletado(registros, semana, dia, rutina) {
  const p = progresoDia(registros, semana, dia, rutina);
  return p && p.hechas === p.total;
}

// 1RM estimado (Epley): peso × (1 + reps/30)
export function calcular1RM(registros, semana, dia, ejercicio, totalSeries, reps) {
  let max1rm = null;
  for (let s = 0; s < totalSeries; s++) {
    const peso = parseFloat(registros[claveRegistro(semana, dia, ejercicio, s, "peso")]);
    if (!isNaN(peso) && peso > 0) {
      const rm = peso * (1 + reps / 30);
      if (max1rm === null || rm > max1rm) max1rm = rm;
    }
  }
  return max1rm;
}

export function volumenDia(registros, semana, dia, rutina) {
  const ejs = rutina[dia]?.ejercicios || [];
  let vol = 0;
  ejs.forEach((e) => {
    for (let s = 0; s < e.series; s++) {
      if (registros[claveRegistro(semana, dia, e.nombre, s, "check")]) {
        const p = parseFloat(registros[claveRegistro(semana, dia, e.nombre, s, "peso")]);
        if (!isNaN(p) && p > 0) vol += p * e.reps;
      }
    }
  });
  return vol > 0 ? vol : null;
}

export function calcularStreak(registros, rutina) {
  const semanaActual = getCurrentWeekKey();
  let streak = 0;
  let weekKey = semanaActual;
  const diasEntrenamiento = DIAS.filter((d) => rutina[d]?.ejercicios?.length > 0);

  for (let i = 0; i < 104; i++) {
    const diasCompletados = diasEntrenamiento.filter((dia) => {
      const ejs = rutina[dia]?.ejercicios || [];
      let total = 0, done = 0;
      ejs.forEach((e) => {
        for (let s = 0; s < e.series; s++) {
          total++;
          if (registros[`${weekKey}_${dia}_${e.nombre}_${s}_check`]) done++;
        }
      });
      return total > 0 && done === total;
    });
    if (diasCompletados.length >= 3) {
      streak++;
    } else {
      // Si es la semana actual, puede estar en progreso — no romper racha
      if (i === 0) { weekKey = new Date(weekKey + "T12:00:00"); weekKey.setDate(weekKey.getDate() - 7); weekKey = weekKey.toISOString().split("T")[0]; continue; }
      break;
    }
    const d = new Date(weekKey + "T12:00:00");
    d.setDate(d.getDate() - 7);
    weekKey = d.toISOString().split("T")[0];
  }
  return streak;
}
