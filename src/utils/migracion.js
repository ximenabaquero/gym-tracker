// Reescribe las claves de `registros` cuando un ejercicio se renombra o se mueve de día,
// para no perder su historial. `cambios`: [{ deDia, deNombre, aDia, aNombre }].
//
// Las claves tienen la forma `${semana}_${dia}_${ejercicio}_${serie}_${tipo}`. Buscamos el
// fragmento `_${deDia}_${deNombre}_` (el underscore final evita colisiones con nombres que
// empiezan igual) y lo sustituimos por `_${aDia}_${aNombre}_`. Las notas (`${semana}_${dia}_nota`)
// no contienen nombre de ejercicio, así que no se ven afectadas.
export function migrarClaves(registros, cambios) {
  if (!cambios || !cambios.length) return registros;
  const next = {};
  for (const [key, val] of Object.entries(registros)) {
    let nk = key;
    for (const c of cambios) {
      const viejo = `_${c.deDia}_${c.deNombre}_`;
      const idx = nk.indexOf(viejo);
      if (idx !== -1) {
        nk = nk.slice(0, idx) + `_${c.aDia}_${c.aNombre}_` + nk.slice(idx + viejo.length);
        break;
      }
    }
    next[nk] = val;
  }
  return next;
}

// Calcula los cambios (renombrado / cambio de día) entre dos rutinas, emparejando por `id`.
export function calcularCambios(anterior, nueva, dias) {
  const prevPorId = {};
  dias.forEach((dia) => (anterior[dia]?.ejercicios || []).forEach((e) => {
    if (e.id) prevPorId[e.id] = { dia, nombre: e.nombre };
  }));
  const cambios = [];
  dias.forEach((dia) => (nueva[dia]?.ejercicios || []).forEach((e) => {
    const prev = e.id && prevPorId[e.id];
    if (prev && (prev.dia !== dia || prev.nombre !== e.nombre)) {
      cambios.push({ deDia: prev.dia, deNombre: prev.nombre, aDia: dia, aNombre: e.nombre });
    }
  }));
  return cambios;
}
