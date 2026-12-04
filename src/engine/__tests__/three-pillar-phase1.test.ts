import { describe, expect, it } from 'vitest';
import { withdrawOffshore } from '../bank';
import { createRaidEncounter, resolveRaidChoice } from '../combat';
import { getPlayerHeatFloor } from '../heatOps';
import { getEffectiveBrokerTax } from '../market';
import {
  advanceDays,
  buyCommodity,
  computeTradeHeatGain,
  createInitialState,
  gangAction,
} from '../turnProcessor';
import {
  getPlayerUnderworldAlignment,
  shiftUnderworldRep,
} from '../underworld';
import {
  UNIDENTIFIED_WP_CAP,
  addWantedPoints,
  getPlayerWantedStars,
  getWantedStars,
  isWantedNoFlyActive,
} from '../wanted';
import { hydrateSavedState } from '../../utils/saveManager';

describe('3-Pillar Architecture Phase 1 — Heat 3.0, Bipolar Reputation, Wanted Stars & Rebalanced Perks', () => {
  it('Heat 3.0 cools all the way to 0% for calm millionaires with zero permanent wealth floor', () => {
    const base = createInitialState('90d', 9101, 'legendary');
    const richCalm = { ...base, dirtyCash: 15_000_000, debt: 0, heat: 3 };
    expect(getPlayerHeatFloor(richCalm)).toBe(0);
    const next = advanceDays(richCalm, 2);
    expect(next.heat).toBe(0);
  });

  it('Heat 3.0 Operational Noise distinguishes Quiet Ghost Ops from Loud City Floods', () => {
    const quiet = computeTradeHeatGain({
      qty: 12,
      weightPerUnit: 1.5,
      tradeValue: 1_000,
      itemHeatFactor: 0.4,
      cityMarketCapacity: 200,
      cityPoliceMult: 1.0,
      eventPoliceMult: 1.0,
      diffHeatGainMult: 1.0,
      stealthMult: 0.65,
      wantedStars: 0,
      isSell: true,
    });
    const flood = computeTradeHeatGain({
      qty: 120,
      weightPerUnit: 0.25,
      tradeValue: 400_000,
      itemHeatFactor: 2.2,
      cityMarketCapacity: 160,
      cityPoliceMult: 1.6,
      eventPoliceMult: 1.0,
      diffHeatGainMult: 1.0,
      stealthMult: 1.0,
      wantedStars: 3,
      isSell: true,
    });
    expect(quiet).toBeLessThan(1.5);
    expect(flood).toBeGreaterThan(20);
    expect(flood).toBeLessThanOrEqual(32);
  });

  it('Wanted Level Identification Gate: escapes & firefight wins keep you Ghost (<=1★); actual arrest unlocks 2★–5★', () => {
    let s = createInitialState('90d', 9102, 'medium');
    // Unidentified ghost accumulates intel -> strictly capped at 299 WP (1★)
    s = addWantedPoints(s, 600, { identifyOnAdd: false });
    expect(s.wanted?.identified).toBe(false);
    expect(s.wanted?.points).toBe(UNIDENTIFIED_WP_CAP);
    expect(getPlayerWantedStars(s)).toBe(1);

    // Winning a Police firefight keeps you unidentified & activates temporary Post-Firefight Aftermath floor
    let armed = { ...createInitialState('90d', 9103, 'medium'), dirtyCash: 200_000, heat: 56 };
    armed = gangAction(armed, 'hire_combat:soldiers');
    armed = gangAction(armed, 'buy_weapon:shotgun_tac');
    const polRaid = { ...createRaidEncounter(armed, 'police', 't', 't'), firefightChance: 100 };
    const won = resolveRaidChoice({ ...armed, activeRaid: polRaid }, 'firefight').nextState;
    expect(won.wanted?.identified).toBe(false);
    expect(getPlayerHeatFloor(won)).toBe(18);
    expect(won.underworldRep?.score).toBeLessThan(0);

    // Losing a raid (actual arrest) triggers Identification Gate -> unlocks high Wanted Stars & 3★+ No-Fly
    const lostRaid = { ...createRaidEncounter(armed, 'fbi', 't', 't'), escapeChance: 0 };
    const arrested = resolveRaidChoice({ ...armed, activeRaid: lostRaid }, 'escape').nextState;
    expect(arrested.wanted?.identified).toBe(true);
    expect(arrested.wanted?.timesArrested).toBe(1);
    const highWanted = addWantedPoints(arrested, 700, { frontCoverApplies: false });
    expect(getWantedStars(highWanted.wanted!.points)).toBeGreaterThanOrEqual(3);
    expect(isWantedNoFlyActive(highWanted)).toBe(true);
    expect(isWantedNoFlyActive({ ...highWanted, gang: { ...highWanted.gang, hasFakePassport: true } })).toBe(false);
  });

  it('Symmetric 5x5 Underworld Reputation shifts broker tax & titles between The Infamous and The Untouchable', () => {
    const base = { ...createInitialState('90d', 9104, 'medium'), heat: 65 }; // base heat brokerTax = 0.10
    const infamous = shiftUnderworldRep(base, -1350, 'عنف', 'Ruthless violence');
    const untouchable = shiftUnderworldRep(base, 1350, 'وفاء', 'Honorable dealings');

    expect(getPlayerUnderworldAlignment(infamous).tier).toBe('infamy_5');
    expect(getPlayerUnderworldAlignment(infamous).nameEn).toBe('The Infamous');
    expect(getPlayerUnderworldAlignment(untouchable).tier).toBe('honor_5');
    expect(getPlayerUnderworldAlignment(untouchable).nameEn).toBe('The Untouchable');
    expect(getEffectiveBrokerTax(infamous)).toBeCloseTo(0.23, 3);
    expect(getEffectiveBrokerTax(untouchable)).toBeCloseTo(0.01, 3);
  });

  it('30d Legendary caps daily debt interest at 3.5%/d with 4-day half-interest opening grace & AML Offshore cap', () => {
    const leg30 = createInitialState('30d', 9105, 'legendary');
    expect(leg30.dirtyCash).toBe(2200);
    expect(leg30.debt).toBe(6000);
    expect(leg30.debtInterestRate).toBeLessThanOrEqual(0.035);

    const day2 = advanceDays(leg30, 1);
    expect(day2.debt).toBe(Math.round(6000 * (1 + leg30.debtInterestRate * 0.5)));

    // Offshore repatriation AML cap
    const rich = {
      ...createInitialState('90d', 9106, 'medium'),
      cityId: 'cayman',
      frontLevel: 0,
      suspicion: 0,
      bank: { ...leg30.bank, offshoreUnlocked: true, offshore: 2_000_000, checking: 0 },
    };
    expect(withdrawOffshore(rich, 100_000).suspicion).toBe(0);
    expect(withdrawOffshore(rich, 1_000_000).suspicion).toBeGreaterThan(0);
  });

  it('Legacy saves without wanted/underworldRep hydrate cleanly via saveManager', () => {
    const base = createInitialState('90d', 9107, 'medium');
    const legacy = { ...base };
    delete legacy.wanted;
    delete legacy.underworldRep;
    const hydrated = hydrateSavedState(legacy);
    expect(hydrated.wanted?.points).toBe(0);
    expect(hydrated.wanted?.identified).toBe(false);
    expect(hydrated.underworldRep?.score).toBe(0);

    // Quick trade sanity check
    const traded = buyCommodity({ ...hydrated, dirtyCash: 50_000, heat: 0 }, 'weed', 5);
    expect(traded.heat).toBeGreaterThan(0);
    expect(traded.heat).toBeLessThan(5);
  });
});
