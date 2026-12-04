import { describe, expect, it } from 'vitest';
import {
  hoardMarketToStash,
  openOrUpgradeStashHouse,
  peakDumpStash,
} from '../economy';
import { doesCustomsBribeApply, getEffectiveBrokerTax } from '../market';
import { advanceDays, createInitialState } from '../turnProcessor';
import { GameState } from '../types';
import {
  UNDERWORLD_LADDER_HONOR,
  UNDERWORLD_LADDER_INFAMY,
  getUnderworldAlignment,
  shiftUnderworldRep,
} from '../underworld';
import {
  WANTED_STAR_THRESHOLDS,
  addWantedPoints,
  getWantedProgress,
  isWantedNoFlyActive,
} from '../wanted';

describe('Phase 5/6 — Consistency Seal, Escalating Non-Linear Wanted & Symmetric 5x5 Reputation', () => {
  it('hoardMarketToStash & peakDumpStash apply unified getEffectiveBrokerTax for The Infamous vs The Untouchable', () => {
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

    // The Infamous (-1350 UP) => 10% heat + 13% infamy_5 = 23% broker tax
    const infamous = shiftUnderworldRep(withStash, -1350, 'قسوة', 'The Infamous');
    expect(getEffectiveBrokerTax(infamous)).toBeCloseTo(0.23, 3);
    const hoardedInf = hoardMarketToStash(infamous, cid, 5);
    const expectedInfBuyUnit = Math.round(basePrice * 1.23);
    expect(infamous.dirtyCash - hoardedInf.dirtyCash).toBe(expectedInfBuyUnit * 5);

    // The Untouchable (+1350 UP) => 10% heat - 9% honor_5 = 1% broker tax
    const untouchable = shiftUnderworldRep(withStash, 1350, 'وفاء', 'The Untouchable');
    expect(getEffectiveBrokerTax(untouchable)).toBeCloseTo(0.01, 3);
    const hoardedHon = hoardMarketToStash(untouchable, cid, 5);
    const expectedHonBuyUnit = Math.round(basePrice * 1.01);
    expect(untouchable.dirtyCash - hoardedHon.dirtyCash).toBe(expectedHonBuyUnit * 5);

    // Peak Dump pays higher net revenue for The Untouchable than The Infamous
    const dumpedInf = peakDumpStash(hoardedInf, cid);
    const dumpedHon = peakDumpStash(hoardedHon, cid);
    const honGain = dumpedHon.dirtyCash - hoardedHon.dirtyCash;
    const infGain = dumpedInf.dirtyCash - hoardedInf.dirtyCash;
    expect(honGain).toBeGreaterThan(infGain);
  });

  it('Escalating Non-Linear Wanted Stars (0..2500 WP) & Symmetric 5x5 Underworld Reputation Titles verify strictly', () => {
    // Strictly escalating gaps: 100 < 200 < 350 < 550 < 800
    for (let i = 1; i < WANTED_STAR_THRESHOLDS.length - 1; i++) {
      const prevGap = WANTED_STAR_THRESHOLDS[i] - WANTED_STAR_THRESHOLDS[i - 1];
      const nextGap = WANTED_STAR_THRESHOLDS[i + 1] - WANTED_STAR_THRESHOLDS[i];
      expect(nextGap).toBeGreaterThan(prevGap);
    }
    expect(getWantedProgress(650).stars).toBe(3);
    expect(getWantedProgress(650).wpToNextStar).toBe(550);
    expect(getWantedProgress(2000).stars).toBe(5);

    // Symmetric 5 vs 5 Underworld Reputation ladder
    expect(UNDERWORLD_LADDER_INFAMY.length).toBe(5);
    expect(UNDERWORLD_LADDER_HONOR.length).toBe(5);
    for (let i = 0; i < 5; i++) {
      expect(UNDERWORLD_LADDER_INFAMY[i].threshold).toBe(UNDERWORLD_LADDER_HONOR[i].threshold);
    }
    expect(getUnderworldAlignment(-550).nameEn).toBe('The Butcher');
    expect(getUnderworldAlignment(550).nameEn).toBe('The Consigliere');
    expect(getUnderworldAlignment(-1350).nameEn).toBe('The Infamous');
    expect(getUnderworldAlignment(1350).nameEn).toBe('The Untouchable');
  });

  it('3★+ Wanted Airport Watchlist blocks international travel even when Heat is 0%, unless Fake Passport or Bribe is used', () => {
    let s: GameState = {
      ...createInitialState('90d', 9502, 'medium'),
      dirtyCash: 250_000,
      heat: 0,
      cityId: 'bronx',
      inventory: {},
    };
    s = addWantedPoints(s, 700, { identifyOnAdd: true, frontCoverApplies: false });
    expect(isWantedNoFlyActive(s)).toBe(true);
    expect(doesCustomsBribeApply(s, 'medellin')).toBe(true);

    const blocked = advanceDays(s, 2, 'medellin', false);
    expect(blocked.cityId).toBe('bronx');

    const withPassport: GameState = {
      ...s,
      gang: { ...s.gang, hasFakePassport: true },
    };
    expect(isWantedNoFlyActive(withPassport)).toBe(false);
    const flew = advanceDays(withPassport, 2, 'medellin', false);
    expect(flew.cityId).toBe('medellin');
  });
});
