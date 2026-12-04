import { describe, expect, it } from 'vitest';
import { DIFFICULTY_CONFIGS } from '../../data/difficulty';
import { withdrawOffshore } from '../bank';
import { getPlayerHeatFloor } from '../heatOps';
import {
  advanceDays,
  buyCommodity,
  computeTradeHeatGain,
  createInitialState,
  sellCommodity,
} from '../turnProcessor';

describe('Realism Phase A — Heat 2.0, Legendary Balance & Loophole Hardening', () => {
  it('Heat 2.0: quiet street trades produce low heat while flooding a city spikes heat', () => {
    const quietHeat = computeTradeHeatGain({
      qty: 10,
      weightPerUnit: 1,
      tradeValue: 15_000,
      itemHeatFactor: 0.6,
      cityMarketCapacity: 200,
      cityPoliceMult: 1.0,
      eventPoliceMult: 1.0,
      diffHeatGainMult: 1.0,
      stealthMult: 0.75,
      frontLevel: 2,
      isSell: true,
    });

    const floodHeat = computeTradeHeatGain({
      qty: 150,
      weightPerUnit: 1,
      tradeValue: 450_000,
      itemHeatFactor: 1.6,
      cityMarketCapacity: 200,
      cityPoliceMult: 1.4,
      eventPoliceMult: 1.0,
      diffHeatGainMult: 1.0,
      stealthMult: 1.0,
      frontLevel: 0,
      isSell: true,
    });

    expect(quietHeat).toBeLessThan(3);
    expect(floodHeat).toBeGreaterThan(15);
    expect(floodHeat).toBeLessThanOrEqual(34);
  });

  it('Heat 2.0: buy/sell on a normal deal no longer teleports Heat to 100', () => {
    const base = createInitialState('90d', 7101, 'medium');
    const funded = { ...base, dirtyCash: 100_000, heat: 0 };
    const bought = buyCommodity(funded, 'cocaine', 10);
    expect(bought.heat).toBeGreaterThan(0);
    expect(bought.heat).toBeLessThan(25);

    const sold = sellCommodity(bought, 'cocaine', 10);
    expect(sold.heat).toBeLessThan(45);
  });

  it('Heat 2.0: Legal Front cover scales down forced wealth Street Heat floor to 0% at Lv.5', () => {
    const leg = createInitialState('90d', 7102, 'legendary');
    const lv0 = { ...leg, dirtyCash: 12_000_000, debt: 0, frontLevel: 0 };
    const lv3 = { ...lv0, frontLevel: 3 };
    const lv5 = { ...lv0, frontLevel: 5 };

    expect(getPlayerHeatFloor(lv0)).toBe(DIFFICULTY_CONFIGS.legendary.heatFloorTenMil);
    expect(getPlayerHeatFloor(lv3)).toBeLessThan(getPlayerHeatFloor(lv0));
    expect(getPlayerHeatFloor(lv5)).toBe(0);
  });

  it('Legendary opening gives fair starting capital & 5-day half-interest grace period', () => {
    const leg = createInitialState('90d', 7103, 'legendary');
    expect(leg.dirtyCash).toBe(2000);
    expect(leg.debt).toBe(6500);

    const day2 = advanceDays(leg, 1);
    const expectedHalfRate = leg.debtInterestRate * 0.5;
    expect(day2.debt).toBe(Math.round(6500 * (1 + expectedHalfRate)));
  });

  it('Offshore repatriation triggers AML Audit Suspicion on massive single withdrawals above Front cap', () => {
    const base = createInitialState('90d', 7104, 'medium');
    const rich = {
      ...base,
      cityId: 'cayman',
      frontLevel: 0,
      suspicion: 0,
      bank: { ...base.bank, offshoreUnlocked: true, offshore: 2_000_000, checking: 0 },
    };

    // Normal $50K withdrawal under $250K cap -> 0 suspicion
    const normalW = withdrawOffshore(rich, 50_000);
    expect(normalW.suspicion).toBe(0);

    // Massive $1M withdrawal at Front Lv.0 -> raises Audit Suspicion
    const hugeW = withdrawOffshore(rich, 1_000_000);
    expect(hugeW.suspicion).toBeGreaterThan(0);
  });
});
