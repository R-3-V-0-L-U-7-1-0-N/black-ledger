import { describe, expect, it } from 'vitest';
import {
  hoardMarketToStash,
  openOrUpgradeStashHouse,
  peakDumpStash,
} from '../economy';
import { doesCustomsBribeApply, getEffectiveBrokerTax } from '../market';
import { advanceDays, createInitialState } from '../turnProcessor';
import { GameState } from '../types';
import { shiftUnderworldRep } from '../underworld';
import { addWantedPoints, isWantedNoFlyActive } from '../wanted';

describe('Phase 5 — Full 3-Pillar Consistency Seal (Broker Tax & 3★+ No-Fly Parity)', () => {
  it('hoardMarketToStash & peakDumpStash apply unified getEffectiveBrokerTax for Infamous vs Revered', () => {
    const base: GameState = {
      ...createInitialState('90d', 9501, 'medium'),
      dirtyCash: 250_000,
      heat: 65, // 10% heat broker tax
      cityId: 'bronx',
    };
    const withStash = openOrUpgradeStashHouse(base);
    const cid = Object.keys(withStash.prices).find(
      (id) => (withStash.prices[id]?.stock ?? 0) >= 10 && (withStash.prices[id]?.demand ?? 0) >= 10
    )!;
    const basePrice = withStash.prices[cid].price;

    // Infamous (-85) => 10% heat + 12% infamous = 22% broker tax
    const infamous = shiftUnderworldRep(withStash, -85, 'قسوة', 'Infamous');
    expect(getEffectiveBrokerTax(infamous)).toBeCloseTo(0.22, 3);
    const hoardedInf = hoardMarketToStash(infamous, cid, 5);
    const expectedInfBuyUnit = Math.round(basePrice * 1.22);
    expect(infamous.dirtyCash - hoardedInf.dirtyCash).toBe(expectedInfBuyUnit * 5);

    // Revered (+85) => 10% heat - 8% revered = 2% broker tax
    const revered = shiftUnderworldRep(withStash, 85, 'وفاء', 'Revered');
    expect(getEffectiveBrokerTax(revered)).toBeCloseTo(0.02, 3);
    const hoardedRev = hoardMarketToStash(revered, cid, 5);
    const expectedRevBuyUnit = Math.round(basePrice * 1.02);
    expect(revered.dirtyCash - hoardedRev.dirtyCash).toBe(expectedRevBuyUnit * 5);

    // Peak Dump pays higher net revenue for Revered than Infamous
    const dumpedInf = peakDumpStash(hoardedInf, cid);
    const dumpedRev = peakDumpStash(hoardedRev, cid);
    const revGain = dumpedRev.dirtyCash - hoardedRev.dirtyCash;
    const infGain = dumpedInf.dirtyCash - hoardedInf.dirtyCash;
    expect(revGain).toBeGreaterThan(infGain);
  });

  it('3★+ Wanted Airport Watchlist blocks international travel even when Heat is 0%, unless Fake Passport or Bribe is used', () => {
    let s: GameState = {
      ...createInitialState('90d', 9502, 'medium'),
      dirtyCash: 250000,
      heat: 0,
      cityId: 'bronx',
      inventory: {},
    };
    s = addWantedPoints(s, 520, { identifyOnAdd: true, frontCoverApplies: false });
    expect(isWantedNoFlyActive(s)).toBe(true);
    expect(doesCustomsBribeApply(s, 'medellin')).toBe(true);

    // Blocked without passport & without bribe
    const blocked = advanceDays(s, 2, 'medellin', false);
    expect(blocked.cityId).toBe('bronx');

    // Allowed with Fake Passport
    const withPassport: GameState = {
      ...s,
      gang: { ...s.gang, hasFakePassport: true },
    };
    expect(isWantedNoFlyActive(withPassport)).toBe(false);
    const flew = advanceDays(withPassport, 2, 'medellin', false);
    expect(flew.cityId).toBe('medellin');
  });
});
