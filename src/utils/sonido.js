// Aviso sonoro sin archivos: un chime corto generado con Web Audio.
// El AudioContext se crea/reanuda con `primeAudio()` desde un gesto del usuario
// (al iniciar el timer) para cumplir la política de autoplay del navegador.

let ctx = null;

export function primeAudio() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!ctx) ctx = new AC();
    if (ctx.state === "suspended") ctx.resume();
  } catch {
    ctx = null;
  }
  return ctx;
}

// Dos notas ascendentes (660 -> 880 Hz) con envolvente suave.
export function chime() {
  try {
    const c = primeAudio();
    if (!c) return;
    const now = c.currentTime;
    [660, 880].forEach((freq, i) => {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      osc.connect(gain);
      gain.connect(c.destination);
      const t = now + i * 0.18;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      osc.start(t);
      osc.stop(t + 0.4);
    });
  } catch {}
}
