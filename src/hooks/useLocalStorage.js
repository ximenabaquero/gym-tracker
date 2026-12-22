import { useState, useEffect } from "react";

// Escribe en localStorage y dice si pudo. Falla con el almacenamiento lleno o bloqueado.
export function guardarEnLocal(key, value, raw = false) {
  try {
    localStorage.setItem(key, raw ? value : JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

// Estado persistido en localStorage. Por defecto serializa con JSON;
// con { raw: true } guarda/lee el string tal cual (ej. el tema).
//
// Devuelve [valor, setValor, fallo]. `fallo` es true si lo que se ve en pantalla NO está
// guardado: quien persista datos que no se pueden perder tiene que enseñarlo.
export function useLocalStorage(key, initialValue, { raw = false } = {}) {
  const [value, setValue] = useState(() => {
    let stored = null;
    try {
      stored = localStorage.getItem(key);
      if (stored === null || stored === "null") {
        return typeof initialValue === "function" ? initialValue() : initialValue;
      }
      return raw ? stored : JSON.parse(stored);
    } catch {
      // JSON corrupto: preservar el crudo antes de que el efecto de escritura
      // lo sobreescriba con el valor inicial (evita pérdida silenciosa).
      try {
        if (stored != null) localStorage.setItem(key + "_corrupto", stored);
      } catch {}
      return typeof initialValue === "function" ? initialValue() : initialValue;
    }
  });
  const [fallo, setFallo] = useState(false);

  useEffect(() => {
    // El resultado solo se conoce al escribir, y casi siempre es el mismo `false` de
    // antes: React no re-renderiza.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFallo(!guardarEnLocal(key, value, raw));
  }, [key, value, raw]);

  return [value, setValue, fallo];
}
