// Plantillas de rutina para el onboarding: rutina vacía + presets genéricos.
import { DIAS } from "./rutina.js";

function descanso() {
  return { label: "Descanso 🛌", color: "#A0A0B0", ejercicios: [] };
}

// Rutina vacía: los 7 días en descanso.
export function rutinaVacia() {
  const r = {};
  DIAS.forEach((d) => { r[d] = descanso(); });
  return r;
}

// Construye una rutina a partir de un mapa parcial { DIA: {label,color,ejercicios} };
// los días no incluidos quedan en descanso.
function construir(dias) {
  const r = rutinaVacia();
  Object.entries(dias).forEach(([d, info]) => { r[d] = info; });
  return r;
}

// catalogoId (opcional) vincula al catálogo de ejercicios (GIF + instrucciones).
const e = (nombre, series, reps, catalogoId) => (catalogoId ? { nombre, series, reps, catalogoId } : { nombre, series, reps });

export const PLANTILLAS = [
  {
    id: "fullbody",
    nombre: "Full Body 3 días",
    descripcion: "Lun · Mié · Vie — todo el cuerpo cada sesión",
    rutina: construir({
      LUNES: { label: "Full Body A 💪", color: "#FF6B9D", ejercicios: [
        e("Sentadilla", 3, 8, "0043"), e("Press de banca", 3, 8, "0025"), e("Remo con barra", 3, 10, "0027"),
        e("Press militar", 3, 10, "0091"), e("Plancha", 3, 40, "2135"),
      ] },
      MIÉRCOLES: { label: "Full Body B 💪", color: "#60A5FA", ejercicios: [
        e("Peso muerto", 3, 6, "0032"), e("Press inclinado con mancuernas", 3, 10, "0314"), e("Jalón al pecho", 3, 10, "0198"),
        e("Zancadas", 3, 12, "0336"), e("Curl de bíceps", 3, 12, "0294"),
      ] },
      VIERNES: { label: "Full Body C 💪", color: "#34D399", ejercicios: [
        e("Hip Thrust", 3, 10, "1409"), e("Fondos en paralelas", 3, 10, "0814"), e("Remo en máquina", 3, 12, "1350"),
        e("Elevaciones laterales", 3, 15, "0334"), e("Gemelos", 3, 15, "1373"),
      ] },
    }),
  },
  {
    id: "ppl",
    nombre: "Push / Pull / Legs",
    descripcion: "Empuje · Tirón · Pierna",
    rutina: construir({
      LUNES: { label: "Push 🔵", color: "#60A5FA", ejercicios: [
        e("Press de banca", 4, 8, "0025"), e("Press militar", 3, 10, "0091"), e("Press inclinado con mancuernas", 3, 12, "0314"),
        e("Elevaciones laterales", 3, 15, "0334"), e("Extensión de tríceps", 3, 12, "0201"),
      ] },
      MIÉRCOLES: { label: "Pull 🟢", color: "#34D399", ejercicios: [
        e("Dominadas", 4, 8, "0652"), e("Remo con barra", 4, 10, "0027"), e("Jalón al pecho", 3, 12, "0198"),
        e("Curl de bíceps con barra", 3, 12, "0031"), e("Curl martillo", 3, 12, "0313"),
      ] },
      VIERNES: { label: "Legs 🍑", color: "#C77DFF", ejercicios: [
        e("Sentadilla", 4, 8, "0043"), e("Peso muerto rumano", 3, 10, "0085"), e("Prensa de pierna", 3, 12, "0739"),
        e("Curl femoral", 3, 12, "0586"), e("Gemelos", 4, 15, "1373"),
      ] },
    }),
  },
  {
    id: "upperlower",
    nombre: "Upper / Lower",
    descripcion: "Tren superior e inferior, 4 días",
    rutina: construir({
      LUNES: { label: "Upper A 🟡", color: "#FFD93D", ejercicios: [
        e("Press de banca", 4, 8, "0025"), e("Remo con barra", 4, 10, "0027"), e("Press militar", 3, 10, "0091"),
        e("Jalón al pecho", 3, 12, "0198"), e("Curl de bíceps", 3, 12, "0294"),
      ] },
      MARTES: { label: "Lower A 🍑", color: "#FF6B9D", ejercicios: [
        e("Sentadilla", 4, 8, "0043"), e("Peso muerto rumano", 3, 10, "0085"), e("Prensa de pierna", 3, 12, "0739"),
        e("Gemelos", 4, 15, "1373"),
      ] },
      JUEVES: { label: "Upper B 🟠", color: "#FF9A3C", ejercicios: [
        e("Press inclinado con mancuernas", 4, 10, "0314"), e("Remo en máquina", 4, 12, "1350"), e("Elevaciones laterales", 3, 15, "0334"),
        e("Extensión de tríceps", 3, 12, "0201"), e("Curl martillo", 3, 12, "0313"),
      ] },
      VIERNES: { label: "Lower B 🦵", color: "#C77DFF", ejercicios: [
        e("Hip Thrust", 4, 10, "1409"), e("Zancadas", 3, 12, "0336"), e("Curl femoral", 3, 12, "0586"),
        e("Abducción de cadera", 3, 15, "0597"), e("Gemelos", 4, 15, "1373"),
      ] },
    }),
  },
];
