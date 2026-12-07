import { describe, expect, it } from 'vitest';
import { normalizeGangState } from '../../data/upgrades';
import {
  buildAsset,
  collectAssetOutput,
  computeGarrisonDefenseScore,
  deductWalletFunds,
  getAssetDailyOpEx,
  getAssetMaxStorage,
  getAssetTierConfig,
  liquidateAsset,
  normalizeProductionAssets,
  processDailyAssetsTick,
  switchAssetCommodity,
  upgradeAsset,
} from '../assets';
import { createInitialState } from '../turnProcessor';
import { GameState } from '../types';

describe('Phase 1C Part 2A — Production Assets Modularization, Security & Edge-Case Seal (L3/L4)', () => {
  it('1. deductWalletFunds & buildAsset/upgradeAsset block NaN free-spend bypasses & out-of-bounds tiers', () => {
    expect(deductWalletFunds({ dirtyCash: Number.NaN, cleanCash: 0, checking: 0 }, 10_000)).toBeNull();
    expect(deductWalletFunds({ dirtyCash: 50_000, cleanCash: 0, checking: 0 }, Number.NaN)).toBeNull();
    expect(deductWalletFunds({ dirtyCash: 50_000, cleanCash: 0, checking: 0 }, -100)).toBeNull();

    const paid = deductWalletFunds({ dirtyCash: 10_000, cleanCash: 15_000, checking: 20_000 }, 30_000);
    expect(paid).toEqual({ dirtyCash: 0, cleanCash: 0, checking: 15_000 });

    // getAssetTierConfig guards NaN & negative tiers safely
    expect(getAssetTierConfig(Number.NaN).tier).toBe(1);
    expect(getAssetTierConfig(-5).tier).toBe(1);
    expect(getAssetTierConfig(99).tier).toBe(4);

    // NaN dirtyCash MUST NOT let buildAsset succeed for free even when frontLevel & netWorth checks pass via offshore!
    const base = createInitialState('90d', 12201, 'medium');
    const nanBuildState: GameState = {
      ...base,
      frontLevel: 2,
      dirtyCash: Number.NaN,
      cleanCash: 0,
      bank: { ...base.bank, checking: 0, offshoreUnlocked: true, offshore: 100_000 },
    };
    expect(buildAsset(nanBuildState, 'cannabis_estate', 'bronx')).toBe(nanBuildState);

    // Valid build in ideal city 'bronx' (unlockNetWorth=30K, unlockFrontLevel=1, baseCapEx=32K)
    const funded: GameState = {
      ...base,
      frontLevel: 2,
      dirtyCash: 80_000,
      cleanCash: 0,
      debt: 0,
    };
    const built = buildAsset(funded, 'cannabis_estate', 'bronx', 'player');
    expect(built.assets.length).toBe(1);
    expect(built.dirtyCash).toBe(80_000 - 32_000);

    // NaN dirtyCash MUST NOT let upgradeAsset succeed for free!
    const nanUpgrade: GameState = {
      ...built,
      dirtyCash: Number.NaN,
      cleanCash: 0,
      bank: { ...built.bank, checking: 0 },
    };
    expect(upgradeAsset(nanUpgrade, built.assets[0].id)).toBe(nanUpgrade);
  });

  it('2. computeGarrisonDefenseScore uses shared localForce weapon condition curve & ignores jammed weapons', () => {
    const base = createInitialState('90d', 12202, 'medium');
    const funded: GameState = { ...base, frontLevel: 2, dirtyCash: 80_000, debt: 0 };
    const built = buildAsset(funded, 'cannabis_estate', 'bronx', 'player');
    const site = { ...built.assets[0], garrison: 2 };
    const normGang = normalizeGangState(built.gang);

    const jammedState: GameState = {
      ...built,
      gang: {
        ...normGang,
        enforcers: 2,
        combatUnits: { soldiers: 2, sicarios: 0, militia: 0, specops: 0 },
        arsenal: {
          ...normGang.arsenal,
          rifle_ak: { qty: 2, ammo: 40, condition: 8 }, // <= 10 jammed -> 0 weapon bonus
        },
      },
    };
    const healthyState: GameState = {
      ...jammedState,
      gang: {
        ...jammedState.gang,
        arsenal: {
          ...normGang.arsenal,
          rifle_ak: { qty: 2, ammo: 40, condition: 95 },
        },
      },
    };

    const jammedEval = computeGarrisonDefenseScore(site, jammedState);
    const healthyEval = computeGarrisonDefenseScore(site, healthyState);
    expect(healthyEval.perGuardPower).toBeGreaterThan(jammedEval.perGuardPower);
    expect(healthyEval.defenseScore).toBeGreaterThan(jammedEval.defenseScore);
  });

  it('3. assetsTick.ts handles full-batch chemical production with precursors, unpaid OpEx pause, and collect/liquidate cleanly', () => {
    const base = createInitialState('90d', 12203, 'medium');
    // Build synthetic_lab in ideal port hub 'rotterdam' (unlockNetWorth=110K, unlockFrontLevel=2, baseCapEx=175K, cycleDays=2)
    const funded: GameState = {
      ...base,
      cityId: 'rotterdam',
      frontLevel: 3,
      dirtyCash: 300_000,
      debt: 0,
      precursors: 5,
    };
    const built = buildAsset(funded, 'synthetic_lab', 'rotterdam', 'player');
    expect(built.assets.length).toBe(1);
    const site = built.assets[0];
    expect(getAssetMaxStorage(site)).toBeGreaterThan(0);
    expect(getAssetDailyOpEx(site, built.assets)).toBe(1400);

    // Advance 1 day (cycleProgress 0 -> 1): pays OpEx ($1,400), no batch yet
    const tick1 = processDailyAssetsTick(built);
    expect(tick1.opExSpent).toBe(1400);
    expect(tick1.inputCostSpent).toBe(0);
    expect(tick1.nextAssets[0].cycleProgress).toBe(1);
    expect(tick1.nextAssets[0].storedQty).toBe(0);

    // Advance 2nd day (cycleProgress 1 -> 2 === cycleDays): completes batch using precursors!
    const day2State: GameState = {
      ...built,
      day: built.day + 1,
      dirtyCash: tick1.dirtyCash,
      cleanCash: tick1.cleanCash,
      bank: { ...built.bank, checking: tick1.checking },
      precursors: tick1.precursors,
      assets: tick1.nextAssets,
      prngState: tick1.nextPrng,
    };
    const tick2 = processDailyAssetsTick(day2State);
    expect(tick2.nextAssets[0].cycleProgress).toBe(0);
    expect(tick2.nextAssets[0].storedQty).toBeGreaterThan(0);
    expect(tick2.precursors).toBeLessThan(5);
    expect(tick2.inputCostSpent).toBeGreaterThan(0);

    // Collect partial output & verify inventory + remaining site storage
    const readyCollect: GameState = {
      ...day2State,
      assets: tick2.nextAssets,
      dirtyCash: tick2.dirtyCash,
    };
    const storedBefore = readyCollect.assets[0].storedQty;
    const collected = collectAssetOutput(readyCollect, readyCollect.assets[0].id, 5);
    expect(collected.inventory.meth.qty).toBe(5);
    expect(collected.assets[0].storedQty).toBe(storedBefore - 5);

    // Invalid commodityId switch is rejected safely without crash
    expect(switchAssetCommodity(collected, collected.assets[0].id, 'nonexistent_item')).toBe(collected);

    // Liquidate returns 55% CapEx + 50% stored stock salvage cleanly
    const liquidated = liquidateAsset(collected, collected.assets[0].id);
    expect(liquidated.assets.length).toBe(0);
    expect(liquidated.dirtyCash).toBeGreaterThan(collected.dirtyCash);

    // normalizeProductionAssets sanitizes NaN fields safely
    const norm = normalizeProductionAssets([
      {
        id: 'bad-1',
        typeId: 'cannabis_estate',
        cityId: 'bronx',
        tier: Number.NaN,
        storedQty: Number.POSITIVE_INFINITY,
        assetHeat: Number.NaN,
      },
    ]);
    expect(norm.length).toBe(1);
    expect(norm[0].tier).toBe(1);
    expect(norm[0].storedQty).toBe(0);
    expect(norm[0].assetHeat).toBe(5);
  });
});
