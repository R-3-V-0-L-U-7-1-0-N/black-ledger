import { describe, expect, it } from 'vitest';
import { advanceDays, createInitialState } from '../turnProcessor';
import { GameState } from '../types';

describe('Phase 1D Part 3B — Day Advancer Pipeline, Edge-Case Safety & Determinism Seal (L3/L4)', () => {
  it('1. advanceDays guards days <= 0, NaN, and Infinity cleanly without infinite loops or 0-day travel', () => {
    const base = createInitialState('90d', 13401, 'medium');

    expect(advanceDays(base, 0, 'manhattan')).toBe(base);
    expect(advanceDays(base, -5, 'manhattan')).toBe(base);
    expect(advanceDays(base, Number.NaN, 'manhattan')).toBe(base);
    expect(advanceDays(base, Number.POSITIVE_INFINITY, 'manhattan')).toBe(base);
  });

  it('2. advanceDays resists out-of-bounds frontLevel/cargoLevel & NaN heat/suspicion/debt without crashing or propagating NaN', () => {
    const base = createInitialState('90d', 13402, 'medium');
    const corrupted: GameState = {
      ...base,
      frontLevel: 99,
      cargoLevel: 99,
      heat: Number.NaN,
      suspicion: Number.NaN,
      debt: Number.NaN,
      dirtyCash: 25_000,
    };

    const next = advanceDays(corrupted, 1);
    expect(next.day).toBe(2);
    expect(Number.isFinite(next.heat)).toBe(true);
    expect(Number.isFinite(next.suspicion)).toBe(true);
    expect(Number.isFinite(next.debt)).toBe(true);
    expect(Number.isFinite(next.dirtyCash)).toBe(true);
  });

  it('3. advanceDays is bit-for-bit deterministic, completes travel & commits reconciled daily Ledger snapshots', () => {
    const base = createInitialState('90d', 13403, 'medium');
    const ready: GameState = {
      ...base,
      dirtyCash: 20_000,
      debt: 0,
      heat: 10,
      suspicion: 0,
    };

    const runA = advanceDays(ready, 2, 'manhattan', false, 'player');
    const runB = advanceDays(ready, 2, 'manhattan', false, 'player');
    expect(runA).toEqual(runB);
    expect(runA.day).toBe(3);
    expect(runA.cityId).toBe('manhattan');

    const snaps = runA.ledger?.dailySnapshots || [];
    expect(snaps.length).toBeGreaterThanOrEqual(2);
    for (const snap of snaps) {
      expect(snap.cashStart + snap.cashDelta).toBe(snap.cashEnd);
      expect(Number.isFinite(snap.netWorth)).toBe(true);
    }
  });
});
