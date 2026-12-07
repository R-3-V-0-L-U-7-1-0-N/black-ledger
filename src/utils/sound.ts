const MUTE_STORAGE_KEY = 'black_ledger_sfx_muted';

let audioCtx: AudioContext | null = null;
let mutedState: boolean | null = null;

function readStoredMute(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    return localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function isSfxMuted(): boolean {
  if (mutedState === null) {
    mutedState = readStoredMute();
  }
  return mutedState;
}

export function setSfxMuted(muted: boolean): void {
  mutedState = Boolean(muted);
  try {
    if (typeof localStorage !== 'undefined') {
      if (mutedState) localStorage.setItem(MUTE_STORAGE_KEY, '1');
      else localStorage.removeItem(MUTE_STORAGE_KEY);
    }
  } catch {
    // ignore storage quota/privacy restrictions
  }
}

export function toggleSfxMuted(): boolean {
  const next = !isSfxMuted();
  setSfxMuted(next);
  return next;
}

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
): void {
  if (isSfxMuted()) return;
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
    osc.onended = () => {
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {
        // ignore already-disconnected nodes
      }
    };
    osc.start(start);
    osc.stop(start + durationSec + 0.02);
  } catch {
    // ignore audio playback errors
  }
}

export const SFX = {
  cash(): void {
    playTone(880, 0.07, 'triangle', 0.07, 0);
    playTone(1320, 0.1, 'triangle', 0.07, 0.06);
  },
  travel(): void {
    playTone(320, 0.12, 'sine', 0.07, 0);
    playTone(480, 0.16, 'sine', 0.07, 0.09);
  },
  pager(): void {
    playTone(1046, 0.08, 'square', 0.04, 0);
  },
  danger(): void {
    playTone(220, 0.18, 'sawtooth', 0.08, 0);
    playTone(165, 0.24, 'sawtooth', 0.08, 0.16);
  },
  chat(): void {
    playTone(784, 0.075, 'sine', 0.09, 0);
    playTone(1175, 0.11, 'sine', 0.09, 0.07);
  },
};
