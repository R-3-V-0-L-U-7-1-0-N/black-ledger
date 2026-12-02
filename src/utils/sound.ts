let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  try {
    if (typeof window === 'undefined') return null;
    const AudioContextCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioContextCtor) return null;
    if (!audioCtx || audioCtx.state === 'closed') {
      audioCtx = new AudioContextCtor();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch {
    return null;
  }
}

function playTone(
  freq: number,
  durationSec: number,
  type: OscillatorType = 'sine',
  volume: number = 0.08,
  delaySec: number = 0
) {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const start = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + durationSec + 0.02);
  } catch {
    // ignore audio playback errors
  }
}

export const SFX = {
  cash() {
    playTone(880, 0.07, 'triangle', 0.07, 0);
    playTone(1320, 0.1, 'triangle', 0.07, 0.06);
  },
  travel() {
    playTone(320, 0.12, 'sine', 0.07, 0);
    playTone(480, 0.16, 'sine', 0.07, 0.09);
  },
  pager() {
    playTone(1046, 0.08, 'square', 0.04, 0);
  },
  danger() {
    playTone(220, 0.18, 'sawtooth', 0.08, 0);
    playTone(165, 0.24, 'sawtooth', 0.08, 0.16);
  },
  chat() {
    // Crisp two-note notification beep for incoming chat messages
    playTone(784, 0.075, 'sine', 0.09, 0);
    playTone(1175, 0.11, 'sine', 0.09, 0.07);
  },
};