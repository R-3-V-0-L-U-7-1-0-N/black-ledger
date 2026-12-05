import { describe, expect, it } from 'vitest';
import {
  assignAssetGarrison,
  buildAsset,
  collectAssetOutput,
  getAssetBatchInputCost,
  getAssetBatchOutput,
  getAssetLiquidationBreakdown,
  getAssetMaxStorage,
  liquidateAsset,
  normalizeProductionAssets,
  processDailyAssetsTick,
  setAssetContract,
  setAssetMethod,
} from '../assets';
import { getPlayerHeatFloor } from '../heatOps';
import { applySandboxAction, computeMathXRay } from '../sandbox';
import { advanceDays, createInitialState, isBankrupt } from '../turnProcessor';
import { GameState } from '../types';
import { ASSET_BLUEPRINT_MAP } from '../../data/assets';
import { normalizeGangState } from '../../data/upgrades';
import { hydrateSavedState } from '../../utils/saveManager';

describe('Audit Wave 3 — Production Assets Deep Seal, Heat Floor Timing & Bankruptcy Realism', () => {
  it('Asset Fix #1 & #3: Prorates batch input cost & precursors on near-full storage and stores exact realized unit cost', () => {
    let s: GameState = {
      ...createInitialState('90d', 30001, 'medium'),
      dirtyCash: 500_000,
      frontLevel: 3,
      cityId: 'tijuana',
      precursors: 20,
    };
    s = buildAsset(s, 'synthetic_lab', 'tijuana');
    const a = s.assets[0];
    const bp = ASSET_BLUEPRINT_MAP[a.typeId];
    const maxSt = getAssetMaxStorage(a);
    const fullBatchOut = getAssetBatchOutput(a);
    expect(fullBatchOut).toBeGreaterThan(2);
    const fullInputWithPrec = Math.round(getAssetBatchInputCost(a) * 0.75);

    // Leave room for exactly 2 units (out of fullBatchOut) on batch completion day
    const nearFull: GameState = {
      ...s,
      assets: [{ ...a, storedQty: maxSt - 2, cycleProgress: bp.cycleDays - 1 }],
    };
    const tick = processDailyAssetsTick(nearFull);
    expect(tick.nextAssets[0].storedQty).toBe(maxSt);
    // Input cost MUST be prorated (~10% of full batch), NOT 100%!
    expect(tick.inputCostSpent).toBeLessThan(Math.round(fullInputWithPrec * 0.2));
    // Precursor consumption MUST be prorated (1 drum instead of 3)
    expect(nearFull.precursors! - tick.precursors).toBe(1);

    // Realized avgCost with precursors (-25% input) must be strictly lower than without precursors (+35% input)
    const fullRunWithPrec = processDailyAssetsTick({
      ...s,
      precursors: 10,
      assets: [{ ...a, storedQty: 0, cycleProgress: bp.cycleDays - 1 }],
    });
    const fullRunNoPrec = processDailyAssetsTick({
      ...s,
      precursors: 0,
      assets: [{ ...a, storedQty: 0, cycleProgress: bp.cycleDays - 1 }],
    });
    expect(fullRunWithPrec.nextAssets[0].storedAvgCost).toBeLessThan(
      fullRunNoPrec.nextAssets[0].storedAvgCost
    );
  });

  it('Asset Fix #2: Full-storage Standby & unpaid paused facilities emit 0 Audit Suspicion', () => {
    let s: GameState = {
      ...createInitialState('90d', 30002, 'medium'),
      dirtyCash: 500_000,
      frontLevel: 3,
      cityId: 'manhattan',
    };
    s = buildAsset(s, 'pharma_diversion', 'manhattan');
    const a = s.assets[0];
    const maxSt = getAssetMaxStorage(a);

    // Active facility produces suspicion (+2.8/d)
    const activeTick = processDailyAssetsTick(s);
    expect(activeTick.suspicionDelta).toBeGreaterThan(0);

    // Full-storage Standby facility produces 0 suspicion
    const standbyTick = processDailyAssetsTick({
      ...s,
      assets: [{ ...a, storedQty: maxSt }],
    });
    expect(standbyTick.suspicionDelta).toBe(0);

    // Unpaid paused facility ($0 cash) produces 0 suspicion
    const unpaidTick = processDailyAssetsTick({
      ...s,
      dirtyCash: 0,
      cleanCash: 0,
      bank: { ...s.bank, checking: 0 },
    });
    expect(unpaidTick.suspicionDelta).toBe(0);
  });

  it('Asset Fix #4 & #5: Sealed sites lock collect/method/contract/+guard (allowing -guard); Liquidate salvages 50% stored stock', () => {
    let s: GameState = {
      ...createInitialState('90d', 30003, 'medium'),
      dirtyCash: 500_000,
      frontLevel: 4,
      cityId: 'chefchaouen',
      gang: normalizeGangState({
        ...createInitialState('90d', 30003, 'medium').gang,
        combatUnits: { soldiers: 4, sicarios: 0, militia: 0, specops: 0 },
      }),
    };
    s = buildAsset(s, 'cannabis_estate', 'chefchaouen');
    const a = s.assets[0];

    const sealedState: GameState = {
      ...s,
      assets: [{ ...a, storedQty: 20, garrison: 2, sealedDaysLeft: 5 }],
    };
    expect(collectAssetOutput(sealedState, a.id)).toBe(sealedState);
    expect(setAssetMethod(sealedState, a.id, 'shell_cover')).toBe(sealedState);
    expect(setAssetContract(sealedState, a.id, 'shell_import')).toBe(sealedState);
    expect(assignAssetGarrison(sealedState, a.id, 1)).toBe(sealedState);
    // Withdrawing a guard from a sealed site remains allowed
    const pulled = assignAssetGarrison(sealedState, a.id, -1);
    expect(pulled.assets[0].garrison).toBe(1);

    // Unsealed liquidation recovers 55% CapEx + 50% stored stock salvage
    const stocked: GameState = {
      ...s,
      assets: [{ ...a, storedQty: 40, storedPurity: 1.0, sealedDaysLeft: 0 }],
    };
    const breakdown = getAssetLiquidationBreakdown(stocked.assets[0]);
    expect(breakdown.stockSalvage).toBeGreaterThan(0);
    const liq = liquidateAsset(stocked, a.id);
    expect(liq.assets.length).toBe(0);
    expect(liq.dirtyCash).toBe(stocked.dirtyCash + breakdown.totalRefund);
  });

  it('Asset Fix #6 & #7: normalizeProductionAssets sanitizes corrupted saves/snapshots & Math X-Ray excludes sealed OpEx', () => {
    const cleaned = normalizeProductionAssets([
      null,
      { id: 'bad-type', typeId: 'space_laser', cityId: 'bronx' },
      { id: 'bad-city', typeId: 'cannabis_estate', cityId: 'atlantis' },
      {
        id: 'salvageable',
        typeId: 'cannabis_estate',
        cityId: 'chefchaouen',
        commodityId: 'fentanyl', // invalid for cannabis_estate -> falls back to hashish
        tier: 99,
        method: 'hacked',
        inputContract: 'hacked',
        storedQty: 999999,
        assetHeat: Number.NaN,
        garrison: -5,
        investedCapEx: Number.NaN,
      },
    ]);
    expect(cleaned.length).toBe(1);
    expect(cleaned[0].commodityId).toBe('hashish');
    expect(cleaned[0].tier).toBe(4);
    expect(cleaned[0].method).toBe('standard');
    expect(cleaned[0].inputContract).toBe('standard');
    expect(cleaned[0].garrison).toBe(0);
    expect(cleaned[0].assetHeat).toBe(5);
    expect(cleaned[0].storedQty).toBeLessThanOrEqual(getAssetMaxStorage(cleaned[0]));

    // Hydration & Sandbox load_snapshot both apply deep asset sanitization
    const base = createInitialState('90d', 30004, 'medium');
    const hydrated = hydrateSavedState({
      ...base,
      assets: [{ id: 'bad', typeId: 'bogus' as any, cityId: 'bronx' } as any],
    });
    expect(hydrated.assets.length).toBe(0);

    const sb = applySandboxAction(base, {
      kind: 'load_snapshot',
      snapshot: { ...base, assets: [{ id: 'bad', typeId: 'bogus' as any, cityId: 'bronx' } as any] },
    });
    expect(sb.assets.length).toBe(0);

    // Math X-Ray excludes sealed facilities from dailyUpkeepTotal
    let built: GameState = { ...base, dirtyCash: 500_000, frontLevel: 2, cityId: 'chefchaouen' };
    built = buildAsset(built, 'cannabis_estate', 'chefchaouen');
    const activeXray = computeMathXRay(built);
    const sealedXray = computeMathXRay({
      ...built,
      assets: [{ ...built.assets[0], sealedDaysLeft: 5 }],
    });
    expect(sealedXray.dailyUpkeepTotal).toBeLessThan(activeXray.dailyUpkeepTotal);
  });

  it('Invariant Fix #8 & #9: DEA Crackdown respects Heat floor cleanly after advanceDays & $15 leftover bullets do not mask Legendary bankruptcy', () => {
    // 1. DEA crackdown active in current city never produces heat < floor after advanceDays
    let s: GameState = {
      ...createInitialState('90d', 30005, 'easy'),
      cityId: 'miami',
      dirtyCash: 100_000,
      debt: 0,
      heat: 0,
      mapEvents: [
        {
          id: 'ev-dea',
          cityId: 'miami',
          kind: 'dea_crackdown',
          titleAr: 'حملة',
          titleEn: 'DEA Sweep',
          effectAr: '',
          effectEn: '',
          expiresDay: 10,
        },
      ],
    };
    const next = advanceDays(s, 1);
    const floor = getPlayerHeatFloor(next, 'player');
    expect(floor).toBe(12);
    expect(next.heat).toBeGreaterThanOrEqual(floor);

    // 2. Legendary player with $0 cash and 1 single pistol bullet ($15 resale) in a market where cheapest item > $15 IS bankrupt
    const leg = createInitialState('90d', 30006, 'legendary');
    const expensivePrices = Object.fromEntries(
      Object.entries(leg.prices).map(([cid, entry]) => [
        cid,
        { ...entry, price: Math.max(40, entry.price) },
      ])
    );
    const oneBullet: GameState = {
      ...leg,
      cityId: 'manhattan',
      prices: expensivePrices,
      dirtyCash: 0,
      cleanCash: 0,
      gang: normalizeGangState({
        ...leg.gang,
        arsenal: {
          ...normalizeGangState(leg.gang).arsenal,
          pistol_9mm: { qty: 0, ammo: 1, condition: 100 },
        },
      }),
    };
    expect(isBankrupt(oneBullet)).toBe(true);
  });
});
