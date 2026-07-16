// Rutina por defecto y constantes compartidas de la app.

export const RUTINA_DEFAULT = {
  LUNES: {
    label: "Descanso 🛌",
    color: "#A0A0B0",
    ejercicios: [],
  },
  MARTES: {
    label: "Lower A 🍑",
    color: "#FF6B9D",
    ejercicios: [
      { nombre: "Hip Thrust con barra", series: 4, reps: 8, catalogoId: "1409" },
      { nombre: "Sentadilla profunda (back squat)", series: 4, reps: 8, catalogoId: "0043" },
      { nombre: "Romanian Deadlift", series: 3, reps: 12, catalogoId: "0085" },
      { nombre: "Abducción de cadera (máquina)", series: 3, reps: 15, catalogoId: "0597" },
      { nombre: "Gemelos en prensa", series: 3, reps: 15, catalogoId: "0738" },
    ],
  },
  MIÉRCOLES: {
    label: "Descanso 🛌",
    color: "#A0A0B0",
    ejercicios: [],
  },
  JUEVES: {
    label: "Upper 🟡",
    color: "#FFD93D",
    ejercicios: [
      { nombre: "Press inclinado con mancuernas", series: 3, reps: 12, catalogoId: "0314" },
      { nombre: "Remo en máquina", series: 3, reps: 12, catalogoId: "1350" },
      { nombre: "Elevaciones laterales", series: 3, reps: 15, catalogoId: "0334" },
      { nombre: "Curl de bíceps en polea", series: 3, reps: 12, catalogoId: "0868" },
      { nombre: "Extensión de tríceps sobre cabeza", series: 3, reps: 12, catalogoId: "0194" },
      { nombre: "Plancha (core)", series: 3, reps: 40, catalogoId: "2135" },
      { nombre: "Crunch en polea o suelo", series: 3, reps: 15, catalogoId: "0175" },
    ],
  },
  VIERNES: {
    label: "Push 🔵",
    color: "#60A5FA",
    ejercicios: [
      { nombre: "Press de banca plano con barra", series: 4, reps: 8, catalogoId: "0025" },
      { nombre: "Press inclinado con mancuernas", series: 3, reps: 12, catalogoId: "0314" },
      { nombre: "Press militar con barra", series: 3, reps: 12, catalogoId: "0091" },
      { nombre: "Elevaciones laterales", series: 3, reps: 15, catalogoId: "0334" },
      { nombre: "Extensión de tríceps en polea (rope)", series: 3, reps: 12, catalogoId: "0200" },
      { nombre: "Fondos en banco o paralelas", series: 2, reps: 12, catalogoId: "0129" },
    ],
  },
  SÁBADO: {
    label: "Lower B 🍑",
    color: "#C77DFF",
    ejercicios: [
      { nombre: "Bulgarian Split Squat", series: 4, reps: 12, catalogoId: "0099" },
      { nombre: "Hip Thrust con banda", series: 3, reps: 12, catalogoId: "3236" },
      { nombre: "Prensa inclinada (pie alto)", series: 3, reps: 12, catalogoId: "0739" },
      { nombre: "Cable Kickback / patada en polea", series: 3, reps: 15, catalogoId: "0860" },
      { nombre: "Curl femoral acostada", series: 3, reps: 12, catalogoId: "0586" },
    ],
  },
  DOMINGO: {
    label: "Pull 🟢",
    color: "#34D399",
    ejercicios: [
      { nombre: "Jalón al pecho (agarre ancho)", series: 4, reps: 10, catalogoId: "0150" },
      { nombre: "Remo con barra", series: 4, reps: 10, catalogoId: "0027" },
      { nombre: "Remo en polea baja (agarre neutro)", series: 3, reps: 12, catalogoId: "0180" },
      { nombre: "Pull-over en polea", series: 3, reps: 12, catalogoId: "0238" },
      { nombre: "Curl de bíceps con barra", series: 3, reps: 12, catalogoId: "0031" },
      { nombre: "Curl martillo con mancuernas", series: 2, reps: 12, catalogoId: "0313" },
    ],
  },
};

export const DIAS = ["LUNES", "MARTES", "MIÉRCOLES", "JUEVES", "VIERNES", "SÁBADO", "DOMINGO"];

export const COLORES_PRESET = ["#FF6B9D", "#FF9A3C", "#4ECDC4", "#A0A0B0", "#C77DFF", "#FFD93D", "#74C69D", "#F87171", "#60A5FA", "#34D399"];
