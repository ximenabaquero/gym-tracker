import { useState, useEffect } from "react";

// Toast efímero que se auto-cierra a los 2.2s.
export function useToast() {
  const [toast, setToast] = useState(null);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 2200);
    return () => clearTimeout(id);
  }, [toast]);

  return [toast, setToast];
}
