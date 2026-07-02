import { useState, useEffect } from "react";

// Estado persistido en localStorage. Por defecto serializa con JSON;
// con { raw: true } guarda/lee el string tal cual (ej. el tema).
export function useLocalStorage(key, initialValue, { raw = false } = {}) {
  const [value, setValue] = useState(() => {
    try {
      const stored = localStorage.getItem(key);
      if (stored === null || stored === "null") {
        return typeof initialValue === "function" ? initialValue() : initialValue;
      }
      return raw ? stored : JSON.parse(stored);
    } catch {
      return typeof initialValue === "function" ? initialValue() : initialValue;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(key, raw ? value : JSON.stringify(value));
    } catch {}
  }, [key, value, raw]);

  return [value, setValue];
}
