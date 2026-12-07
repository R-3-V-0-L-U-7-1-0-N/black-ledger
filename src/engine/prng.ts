/**
 * Deterministic Mulberry32 PRNG (Phase 1A — L4 Hardened).
 * Pure, stateless step functions guaranteeing bit-for-bit identical output across all finite seeds,
 * while safely normalizing non-finite (`NaN`/`Infinity`) inputs so corrupted states never poison streams.
 */

export const PRNG_CONSTANTS = {
  mulberryStep: 0x6d2b79f5,
  uint32Range: 4_294_967_296,
  defaultFallbackSeed: 0,
} as const;

export interface PrngStep {
  value: number;
  nextState: number;
}

export interface PrngBoolStep {
  hit: boolean;
  nextState: number;
}

/** Normalizes any numeric seed into a safe finite 32-bit integer input. */
export function normalizePrngState(state: number): number {
  return Number.isFinite(state) ? state | 0 : PRNG_CONSTANTS.defaultFallbackSeed;
}

/** Advances Mulberry32 by one deterministic step, returning `value` in `[0, 1)`. */
export function nextRand(state: number): PrngStep {
  const safeState = Number.isFinite(state) ? state : PRNG_CONSTANTS.defaultFallbackSeed;
  const t = (safeState + PRNG_CONSTANTS.mulberryStep) | 0;
  let r = Math.imul(t ^ (t >>> 15), 1 | t);
  r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
  const value = ((r ^ (r >>> 14)) >>> 0) / PRNG_CONSTANTS.uint32Range;
  return { value, nextState: t };
}

/** Returns a deterministic float in `[lo, hi)` (auto-orders inverted bounds, guards NaN/Infinity). */
export function randRange(state: number, min: number, max: number): PrngStep {
  const res = nextRand(state);
  const safeMin = Number.isFinite(min) ? min : 0;
  const safeMax = Number.isFinite(max) ? max : safeMin;
  const lo = safeMin <= safeMax ? safeMin : safeMax;
  const hi = safeMin <= safeMax ? safeMax : safeMin;
  return {
    value: lo + res.value * (hi - lo),
    nextState: res.nextState,
  };
}

/** Returns a deterministic integer in inclusive `[lo, hi]`. */
export function randInt(state: number, min: number, max: number): PrngStep {
  const res = nextRand(state);
  const safeMin = Math.floor(Number.isFinite(min) ? min : 0);
  const safeMax = Math.floor(Number.isFinite(max) ? max : safeMin);
  const lo = safeMin <= safeMax ? safeMin : safeMax;
  const hi = safeMin <= safeMax ? safeMax : safeMin;
  const span = hi - lo + 1;
  return {
    value: lo + Math.floor(res.value * span),
    nextState: res.nextState,
  };
}

/** Evaluates a deterministic Bernoulli trial with probability clamped to `[0, 1]`. */
export function randChance(state: number, probability: number): PrngBoolStep {
  const res = nextRand(state);
  const p = Number.isFinite(probability) ? Math.max(0, Math.min(1, probability)) : 0;
  return {
    hit: res.value < p,
    nextState: res.nextState,
  };
}
