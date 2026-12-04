import { describe, expect, it } from 'vitest';
import {
  buildAsset,
  computeGarrisonDefenseScore,
  getAssetDailyHeatRate,
  getAssetDailyOpEx,
  getAssetMaxStorage,
  isAssetStorageStandby,
} from '../assets';
import {
  estimateConvoyEscortFp,
  executeBulkTender,
  getBulkTenderPreview,
  refreshBulkTenders,
} from '../bulkMarket';
import { advanceDays, createInitialState, gangAction } from '../turnProcessor';
import { GameState } from '../types';
import { shiftUnderworldRep } from '../underworld';
import { hydrateSavedState } from '../../utils/saveManager';

describe('3-Pillar Architecture Phase 3 — Endgame Assets, Weighted Garrisons & Cartel Bulk Market', () => {
  it('Full-storage Standby auto-throttles facility OpEx to 30% and gently cools Asset Heat (-1/d)', () => {
    let s: GameState = {
      ...createInitialState('90d', 9301, 'medium'),
      dirtyCash: 600_000,
      frontLevel: 3,
      cityId: 'chefchaouen',
    };
    s = buildAsset(s, 'cannabis_estate', 'chefchaouen');
    const activeAsset = s.assets[0];
    const activeOpEx = getAssetDailyOpEx(activeAsset);
    const maxCap = getAssetMaxStorage(activeAsset);

    const fullAsset = { ...activeAsset, storedQty: maxCap };
    expect(isAssetStorageStandby(fullAsset)).toBe(true);
    expect(getAssetDailyOpEx(fullAsset)).toBe(Math.round(activeOpEx * 0.3));
    expect(getAssetDailyHeatRate(fullAsset, s)).toBe(-1.0);
  });

  it('Weighted Garrison Defense scales with Combat Rank quality and armed Arsenal firepower', () => {
    let base: GameState = {
      ...createInitialState('90d', 9302, 'medium'),
      dirtyCash: 1_500_000,
      frontLevel: 5,
      cityId: 'chefchaouen',
    };
    base = buildAsset(base, 'cannabis_estate', 'chefchaouen');
    const siteWith2Guards = { ...base.assets[0], garrison: 2 };

    // 2 unarmed Street Soldiers
    let weak = gangAction(base, 'hire_combat:soldiers');
    weak = gangAction(weak, 'hire_combat:soldiers');
    const weakEval = computeGarrisonDefenseScore(siteWith2Guards, weak);

    // 2 SpecOps armed with Rifles + ammo
    let elite = gangAction(base, 'upgrade_armory');
    elite = gangAction(elite, 'upgrade_armory');
    elite = gangAction(elite, 'hire_combat:specops');
    elite = gangAction(elite, 'hire_combat:specops');
    elite = gangAction(elite, 'buy_weapon:rifle_ak');
    elite = gangAction(elite, 'buy_weapon:rifle_ak');
    elite = gangAction(elite, 'restock_ammo:rifle_ak');
    const eliteEval = computeGarrisonDefenseScore(siteWith2Guards, elite);

    expect(eliteEval.perGuardPower).toBeGreaterThan(weakEval.perGuardPower * 2);
    expect(eliteEval.defendOddsPct).toBeGreaterThan(weakEval.defendOddsPct);
  });

  it('Cartel Bulk Market generates tenders, slashes ambush risk with Armed Convoy Escort, and exports directly from Assets', () => {
    let s: GameState = {
      ...createInitialState('90d', 9303, 'medium'),
      dirtyCash: 2_000_000,
      frontLevel: 4,
      cityId: 'chefchaouen',
      reputation: {
        ...createInitialState('90d', 9303, 'medium').reputation!,
        rank: 5,
        rp: 1500,
      },
    };
    s = gangAction(s, 'hire_combat:soldiers');
    s = gangAction(s, 'hire_combat:soldiers');
    s = gangAction(s, 'hire_combat:sicarios');
    s = gangAction(s, 'buy_weapon:shotgun_tac');
    s = gangAction(s, 'restock_ammo:shotgun_tac');
    expect(estimateConvoyEscortFp(s)).toBeGreaterThan(0);

    s = refreshBulkTenders(s, true);
    expect(s.bulkMarket!.tenders.length).toBe(4);

    // Find the local sell_contract tender in chefchaouen
    const sellTender = s.bulkMarket!.tenders.find(
      (t) => t.kind === 'sell_contract' && t.cityId === 'chefchaouen'
    )!;
    expect(sellTender).toBeDefined();

    // Armed Escort reduces ambush risk compared to unescorted convoy
    const riskNoEscort = getBulkTenderPreview(s, sellTender, false).effectiveRiskPct;
    const riskArmed = getBulkTenderPreview(s, sellTender, true).effectiveRiskPct;
    expect(riskArmed).toBeLessThan(riskNoEscort);

    // Put stock into a local Production Asset and execute export contract directly without touching street demand
    s = buildAsset(s, 'cannabis_estate', 'chefchaouen');
    s = {
      ...s,
      assets: [
        {
          ...s.assets[0],
          commodityId: sellTender.commodityId,
          storedQty: sellTender.qty + 10,
          storedPurity: 1.25,
          storedAvgCost: 20,
        },
      ],
    };
    const cashBefore = s.dirtyCash;
    const executed = executeBulkTender(s, sellTender.id, true, 'player');
    expect(executed.dirtyCash).toBeGreaterThan(cashBefore);
    expect(executed.assets[0].storedQty).toBe(10);
    expect(executed.bulkMarket!.completedCount).toBe(1);
  });

  it('VIP Bulk Tenders gate on The Patron (+875 UP) / The Untouchable (+1300 UP) or Rank 8+ and hydrate cleanly', () => {
    let s: GameState = {
      ...createInitialState('90d', 9304, 'medium'),
      dirtyCash: 2_000_000,
      reputation: {
        ...createInitialState('90d', 9304, 'medium').reputation!,
        rank: 4,
        rp: 700,
      },
    };
    s = refreshBulkTenders(s, true);
    const vipTender = s.bulkMarket!.tenders.find((t) => t.vipOnly)!;
    expect(vipTender).toBeDefined();

    const atVipCity: GameState = {
      ...s,
      cityId: vipTender.cityId,
      inventory: {
        [vipTender.commodityId]: { qty: vipTender.qty, avgCost: 100, purity: 1.2 },
      },
    };
    // Neutral Rank 4 -> locked out of VIP tender
    expect(getBulkTenderPreview(atVipCity, vipTender, false).canExecute).toBe(false);

    // The Untouchable (+1350 UP) -> unlocks VIP tender + gets +6% payout bonus!
    const honorApex = shiftUnderworldRep(atVipCity, 1350, 'وفاء', 'The Untouchable');
    const revPrev = getBulkTenderPreview(honorApex, vipTender, false);
    expect(revPrev.canExecute).toBe(true);
    expect(revPrev.totalValue).toBe(Math.round(vipTender.qty * vipTender.unitPrice * 1.06));

    // Legacy save hydration & day tick sanity check
    const legacy: GameState = { ...s };
    delete legacy.bulkMarket;
    const hydrated = hydrateSavedState(legacy);
    expect(hydrated.bulkMarket?.tenders).toEqual([]);
    const nextDay = advanceDays(hydrated, 1);
    expect(nextDay.bulkMarket!.tenders.length).toBeGreaterThan(0);
  });
});
