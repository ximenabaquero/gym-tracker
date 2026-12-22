// Formateo de números para la interfaz. Puro y sin dependencias: lo importan los
// componentes directamente (no es conocimiento del almacén, así que no pasa por él).

// Peso sin ceros ni decimales innecesarios: 22.5 -> "22.5", 20.0 -> "20".
export function fmtPeso(n) {
  const v = Math.round(n * 100) / 100;
  return String(v);
}

// Volumen como texto a partir de `{ kg, estimado }` (lo que devuelve volumenDeDia).
// El "≈" NO es decorativo: aparece solo cuando alguna serie tuvo que usar las
// repeticiones de la rutina en vez de unas anotadas de verdad. Un año de historial
// anterior a las reps reales siempre saldrá con "≈", y eso es lo correcto.
// Devuelve null si no hay volumen que enseñar.
export function fmtVolumen(vol) {
  if (!vol || !(vol.kg > 0)) return null;
  return `${vol.estimado ? "≈ " : ""}${Math.round(vol.kg).toLocaleString("es")} kg`;
}

// Duración en minutos -> "48 min" / "1 h 12 min". Null si no hay nada que enseñar.
export function fmtDuracion(min) {
  if (!Number.isFinite(min) || min < 1) return null;
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

// Suma los volúmenes de varios días conservando si el total quedó estimado:
// basta que UNO lo esté para que el total lo sea.
export function sumarVolumenes(vols) {
  let kg = 0;
  let estimado = false;
  for (const v of vols) {
    if (!v) continue;
    kg += v.kg;
    if (v.estimado) estimado = true;
  }
  return kg > 0 ? { kg, estimado } : null;
}

// La meta semanal en palabras: "al menos 3 días por semana".
export function fmtMeta(dias) {
  return dias >= 7 ? "los 7 días de la semana" : `al menos ${dias} ${dias === 1 ? "día" : "días"} por semana`;
}
