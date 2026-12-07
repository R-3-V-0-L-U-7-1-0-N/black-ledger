import { describe, expect, it } from 'vitest';
import {
  buyCommodity,
  computeTradeHeatGain,
  createInitialState,
  doStreetHustle,
  gangAction,
  getCargoDowngradeStatus,
  getFrontDowngradeStatus,
  isBankrupt,
  launderMoney,
  payDebt,
  sellCommodity,
  spendCash,
  upgradeCargo,
  upgradeFront,
} from '../turnProcessor';
import { GameState } from '../types';

describe('Phase 1D Part 3A — turnCore, streetActions & gangActions Security & Modularization Seal (L3/L4)', () => {
  it('1. spendCash, buyCommodity, doStreetHustle, upgradeFront & gangAction seal NaN free-spend bypasses', () => {
    const base = createInitialState('90d', 13301, 'medium');

    // P1 Security Fix: NaN dirtyCash MUST block ALL purchases, upgrades, gang hires & street hustle bypass!
    const nanState: GameState = {
      ...base,
      dirtyCash: Number.NaN,
      cleanCash: 0,
      bank: { ...base.bank, checking: 0 },
    };
    expect(spendCash(nanState, 100, true)).toBeNull();
    expect(buyCommodity(nanState, 'weed', 5)).toBe(nanState);
    expect(upgradeFront(nanState)).toBe(nanState);
    expect(upgradeCargo(nanState)).toBe(nanState);
    expect(gangAction(nanState, 'hire_driver')).toBe(nanState);
    expect(gangAction(nanState, 'buy_light')).toBe(nanState);
    expect(launderMoney(nanState, 500)).toBe(nanState);
    expect(payDebt(nanState, 500)).toBe(nanState);

    // Rich clean cash + NaN dirtyCash MUST NOT bypass the $500 Street Hustle liquidity gate!
    const richCleanNanDirty: GameState = {
      ...base,
      dirtyCash: Number.NaN,
      cleanCash: 25_000,
    };
    expect(doStreetHustle(richCleanNanDirty)).toBe(richCleanNanDirty);
  });

  it('2. isBankrupt, computeTradeHeatGain & downgrade status guards resist NaN & out-of-bounds levels without throwing', () => {
    const leg = createInitialState('90d', 13302, 'legendary');

    // NaN dirtyCash with 0 clean/bank/assets/inventory MUST evaluate as bankrupt (NOT false!)
    const nanBroke: GameState = {
      ...leg,
      dirtyCash: Number.NaN,
      cleanCash: 0,
      inventory: {},
      assets: [],
      stashHouses: {},
      wholesaleListings: [],
      frontLevel: 0,
      cargoLevel: 0,
      bank: { ...leg.bank, checking: 0, offshore: 0, cds: [], bonds: [] },
    };
    expect(isBankrupt(nanBroke, 'player')).toBe(true);

    // Out-of-bounds frontLevel/cargoLevel MUST NOT throw TypeError in isBankrupt, launderMoney or downgrade status!
    const outOfBounds: GameState = { ...leg, frontLevel: 99, cargoLevel: 99, dirtyCash: 50_000 };
    expect(() => isBankrupt(outOfBounds, 'player')).not.toThrow();
    expect(getFrontDowngradeStatus(outOfBounds).targetLevel).toBe(4);
    expect(getCargoDowngradeStatus(outOfBounds).targetLevel).toBe(4);
    expect(Number.isFinite(launderMoney(outOfBounds, 1000).cleanCash)).toBe(true);

    // computeTradeHeatGain returns finite clamped heat even on NaN inputs
    const nanHeat = computeTradeHeatGain({
      qty: Number.NaN,
      weightPerUnit: Number.NaN,
      tradeValue: Number.NaN,
      itemHeatFactor: Number.NaN,
      cityMarketCapacity: Number.NaN,
      cityPoliceMult: Number.NaN,
      eventPoliceMult: Number.NaN,
      diffHeatGainMult: Number.NaN,
      stealthMult: Number.NaN,
      wantedStars: Number.NaN,
      isSell: true,
    });
    expect(Number.isFinite(nanHeat)).toBe(true);
    expect(nanHeat).toBeGreaterThanOrEqual(0.1);
  });

  it('3. Street buy/sell & Gang decomposed actions (hire/buy/restock/maintain/sell) execute cleanly with finite ledger deltas', () => {
    const base = createInitialState('90d', 13303, 'medium');
    const funded: GameState = { ...base, dirtyCash: 150_000, frontLevel: 2, cargoLevel: 2 };

    // Buy & sell weed in Bronx
    const bought = buyCommodity(funded, 'weed', 10, 'player');
    expect(bought.inventory.weed.qty).toBe(10);
    expect(bought.dirtyCash).toBeLessThan(funded.dirtyCash);

    const sold = sellCommodity(bought, 'weed', 5, 'player');
    expect(sold.inventory.weed.qty).toBe(5);
    expect(sold.dirtyCash).toBeGreaterThan(bought.dirtyCash);

    // Gang actions: legacy alias hire_enforcer + buy_light + restock_all_ammo + sell_weapon
    let g = gangAction(sold, 'hire_enforcer', 'player');
    expect(g.gang.enforcers).toBe(1);

    g = gangAction(g, 'buy_light', 'player');
    expect(g.gang.arsenal!.pistol_9mm.qty).toBe(1);

    g = gangAction(g, 'restock_all_ammo', 'player');
    expect(g.gang.arsenal!.pistol_9mm.ammo).toBeGreaterThan(0);

    const cashBeforeSell = g.dirtyCash;
    g = gangAction(g, 'sell_weapon:pistol_9mm', 'player');
    expect(g.gang.arsenal!.pistol_9mm.qty).toBe(0);
    expect(g.dirtyCash).toBeGreaterThan(cashBeforeSell);
  });
});
