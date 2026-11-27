let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  return audioCtx;
}

export function playTone(
  freq: number,
  duration: number = 0.08,
  type: OscillatorType = 'sine',
  volume: number = 0.06
) {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch {
    // Ignore autoplay restrictions
  }
}

export const SFX = {
  cash: () => {
    playTone(880, 0.07, 'triangle', 0.06);
    setTimeout(() => playTone(1320, 0.1, 'triangle', 0.06), 60);
  },
  pager: () => playTone(1100, 0.06, 'square', 0.03),
  danger: () => {
    playTone(220, 0.18, 'sawtooth', 0.08);
    setTimeout(() => playTone(180, 0.22, 'sawtooth', 0.08), 160);
  },
  travel: () => playTone(440, 0.12, 'sine', 0.05),
};