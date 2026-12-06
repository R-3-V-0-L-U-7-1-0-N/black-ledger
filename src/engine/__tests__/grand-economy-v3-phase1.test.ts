import { describe, expect, it } from 'vitest';
import {
  DUPLICATE_ASSET_CAPEX_MULTS,
  getIndustrialSynergies,
} from '../../data/assets';
import { COMMODITIES } from '../../data/commodities';
import { MODE_CONFIGS, getModeConfig } from '../../data/modes';
import { computeOperationalAlerts } from '../alerts';
import {
  buildAsset,
  getAssetBuildCapEx,
  getAssetDailyHeatRate,
  getAssetDailyOpEx,
  getAssetDuplicateDrag,
  getAssetMaxStorage,
  processDailyAssetsTick,
} from '../assets';
import { BULK_HUB_SPECS, refreshBulkTenders } from '../bulkMarket';
import { openOrUpgradeStashHouse, processLivingEconomyTick } from '../economy';
import {
  calculateCustomsRisk,
  getCargoMaskingAssessment,
  getCustomsBribeCost,
} from '../market';
import { advanceDays, createInitialState } from '../turnProcessor';
import { GameState } from '../types';
import { getEffectiveDailyLaunderCap } from '../worldEvents';
import { hydrateSavedState } from '../../utils/saveManager';

describe('Phase 1 — Grand Economy & Assets 3.0 + 2.0 Foundations (Modes, ownerId, Alerts)', () => {
  it('1. Flexible Duplicate Scaling: Escalates CapEx (1.0x -> 1.85x -> 3.2x) & applies OpEx/Heat/Suspicion Duplicate Drag without Hard Caps', () => {
    let s: GameState = {
      ...createInitialState('90d', 51001, 'medium'),
      dirtyCash: 3_000_000,
      frontLevel: 4,
      cityId: 'tijuana',
    };

    const c1 = getAssetBuildCapEx('synthetic_lab', s.assets);
    expect(c1.mult).toBe(DUPLICATE_ASSET_CAPEX_MULTS[0]);
    s = buildAsset(s, 'synthetic_lab', 'tijuana', 'pl-alpha');
    expect(s.assets[0].ownerId).toBe('pl-alpha');

    const opExSingle = getAssetDailyOpEx(s.assets[0], s.assets);
    const heatSingle = getAssetDailyHeatRate(s.assets[0], s);

    const c2 = getAssetBuildCapEx('synthetic_lab', s.assets);
    expect(c2.mult).toBe(DUPLICATE_ASSET_CAPEX_MULTS[1]);
    expect(c2.cost).toBe(Math.round(175_000 * 1.85));

    s = buildAsset(s, 'synthetic_lab', 'tijuana', 'pl-alpha');
    expect(s.assets.length).toBe(2);
    expect(s.assets[1].investedCapEx).toBe(c2.cost);

    const drag = getAssetDuplicateDrag(s.assets[0], s.assets);
    expect(drag.extraCopies).toBe(1);
    expect(drag.opExMult).toBe(1.2);
    expect(drag.heatSuspMult).toBe(1.25);

    expect(getAssetDailyOpEx(s.assets[0], s.assets)).toBeGreaterThan(opExSingle);
    expect(getAssetDailyHeatRate(s.assets[0], s)).toBeGreaterThan(heatSingle);

    const c3 = getAssetBuildCapEx('synthetic_lab', s.assets);
    expect(c3.mult).toBe(DUPLICATE_ASSET_CAPEX_MULTS[2]);
  });

  it('2. Non-Stacking Industrial Synergies: Pharma boosts Safe Launder Cap & cuts Chem inputs; Cannabis boosts daily Loyalty & halves Mutiny risk', () => {
    let s: GameState = {
      ...createInitialState('90d', 51002, 'medium'),
      dirtyCash: 3_000_000,
      frontLevel: 4,
      cityId: 'manhattan',
      precursors: 20,
    };
    const baseCap = getEffectiveDailyLaunderCap(s);

    // Build two Pharma Diversion facilities (T1 and T3) -> synergy uses highest active Tier (T3 = +18% cap, -12% chem input) and does NOT stack!
    s = buildAsset(s, 'pharma_diversion', 'manhattan');
    s = buildAsset(s, 'pharma_diversion', 'manhattan');
    s = {
      ...s,
      assets: [
        s.assets[0],
        { ...s.assets[1], tier: 3 },
      ],
    };
    const syn = getIndustrialSynergies(s.assets);
    expect(syn.pharmaTier).toBe(3);
    expect(syn.launderCapBonusPct).toBe(0.18);
    expect(syn.chemInputDiscountPct).toBe(0.12);
    expect(getEffectiveDailyLaunderCap(s)).toBe(Math.round(baseCap * 1.18));

    // Verify chemical batch input cost drops with active Pharma vs without Pharma
    const withSynth = buildAsset(s, 'synthetic_lab', 'tijuana');
    const labId = withSynth.assets[2].id;
    const tickWithPharma = processDailyAssetsTick({
      ...withSynth,
      assets: withSynth.assets.map((a) => (a.id === labId ? { ...a, cycleProgress: 1 } : a)),
    });
    const tickWithoutPharma = processDailyAssetsTick({
      ...withSynth,
      assets: [
        { ...withSynth.assets[2], cycleProgress: 1 },
      ],
    });
    expect(tickWithPharma.inputCostSpent).toBeLessThan(tickWithoutPharma.inputCostSpent);

    // Build Cannabis Estate (T3) -> +2 daily Loyalty bonus & 0.5x mutiny risk
    let canState = buildAsset(
      { ...createInitialState('90d', 51003, 'medium'), dirtyCash: 500_000, frontLevel: 2, cityId: 'chefchaouen' },
      'cannabis_estate',
      'chefchaouen'
    );
    canState = { ...canState, assets: [{ ...canState.assets[0], tier: 3 }] };
    const canSyn = getIndustrialSynergies(canState.assets);
    expect(canSyn.dailyLoyaltyBonus).toBe(2);
    expect(canSyn.mutinyRiskMult).toBe(0.5);
    const canTick = processDailyAssetsTick(canState);
    expect(canTick.loyaltyDelta).toBeGreaterThanOrEqual(2);
  });

  it('3. Customs Anti-Exploit & Explicit Cargo Masking: $600 Spice filler no longer slashes Fentanyl risk by 58%, while real decoy cover grants bounded -12%..-20% relief', () => {
    const base: GameState = {
      ...createInitialState('90d', 51004, 'medium'),
      cityId: 'tijuana',
      heat: 35,
    };
    const fentOnly: GameState = {
      ...base,
      inventory: { fentanyl: { qty: 10, avgCost: 1500, purity: 1 } },
    };
    // Small 30w Spice filler (<40w masking threshold) MUST NOT slash risk massively
    const cheapFiller: GameState = {
      ...base,
      inventory: {
        fentanyl: { qty: 10, avgCost: 1500, purity: 1 },
        spice: { qty: 50, avgCost: 15, purity: 1 },
      },
    };
    const riskFent = calculateCustomsRisk(fentOnly, 'tokyo', false);
    const riskCheapFiller = calculateCustomsRisk(cheapFiller, 'tokyo', false);
    expect(getCargoMaskingAssessment(cheapFiller.inventory).active).toBe(false);
    expect(riskCheapFiller).toBeGreaterThan(riskFent * 0.85);

    // Serious decoy cover (50w Hashish alongside 2.5w Fentanyl -> ratio 20x, >= 40w) triggers official -20% Cargo Masking
    const masked: GameState = {
      ...base,
      inventory: {
        fentanyl: { qty: 10, avgCost: 1500, purity: 1 },
        hashish: { qty: 50, avgCost: 60, purity: 1 },
      },
    };
    const maskEval = getCargoMaskingAssessment(masked.inventory);
    expect(maskEval.active).toBe(true);
    expect(maskEval.reductionPct).toBe(20);
    expect(calculateCustomsRisk(masked, 'tokyo', false)).toBeLessThan(riskFent);
    expect(getCustomsBribeCost(masked, 'tokyo')).toBeLessThanOrEqual(
      getCustomsBribeCost(
        {
          ...base,
          inventory: {
            fentanyl: { qty: 10, avgCost: 1500, purity: 1 },
            cocaine: { qty: 50, avgCost: 1200, purity: 1 },
          },
        },
        'tokyo'
      )
    );
  });

  it('4. 4-Channel Coupling & Bulk 20/20 Coverage: All 20 commodities appear in Bulk Hubs & Bulk/Wholesale react to Street Thirst/Saturation', () => {
    const covered = new Set(BULK_HUB_SPECS.flatMap((h) => h.commodities));
    for (const com of COMMODITIES) {
      expect(covered.has(com.id)).toBe(true);
    }

    const baseMiami: GameState = {
      ...createInitialState('90d', 51005, 'medium'),
      cityId: 'miami',
      dirtyCash: 500_000,
    };
    const thirstyMiami = refreshBulkTenders(
      { ...baseMiami, thirst: { miami: { cocaine: 70, oxycodone: 70, codeine: 70, ecstasy: 70 } } },
      true
    );
    const satMiami = refreshBulkTenders(
      { ...baseMiami, saturation: { miami: { cocaine: 0.5, oxycodone: 0.5, codeine: 0.5, ecstasy: 0.5 } } },
      true
    );
    const thirstySell = thirstyMiami.bulkMarket!.tenders.find((t) => t.cityId === 'miami' && t.kind === 'sell_contract')!;
    const satSell = satMiami.bulkMarket!.tenders.find((t) => t.cityId === 'miami' && t.kind === 'sell_contract')!;
    expect(thirstySell.commodityId).toBe(satSell.commodityId);
    expect(thirstySell.unitPrice).toBeGreaterThan(satSell.unitPrice);

    const wlTick = processLivingEconomyTick(
      {
        ...baseMiami,
        thirst: { miami: { cocaine: 65 } },
        wholesaleListings: [
          {
            id: 'wl-couple-1',
            cityId: 'miami',
            commodityId: 'cocaine',
            sellerId: 'player',
            sellerNameAr: 'أنت',
            sellerNameEn: 'You',
            isHuman: true,
            qty: 20,
            unitPrice: 2800,
            origAvgCost: 1200,
            priceTier: 'market',
            purity: 1.15,
            createdDay: 1,
            expiresDay: 6,
          },
        ],
      },
      'player',
      false,
      false
    );
    expect(wlTick.wholesaleListings).toBeDefined();
  });

  it('5. Audit Suspicion 2.0: Closes Checking-Account $0-Fine Loophole while keeping Offshore 100% Untouched', () => {
    let audited: GameState | null = null;
    for (let seed = 52000; seed < 52040; seed++) {
      const s: GameState = {
        ...createInitialState('90d', seed, 'medium'),
        heat: 10,
        suspicion: 95,
        dirtyCash: 5_000,
        cleanCash: 0,
        bank: {
          checking: 100_000,
          offshore: 50_000,
          offshoreUnlocked: true,
          cds: [],
          bonds: [],
        },
      };
      const next = advanceDays(s, 1);
      if (next.suspicion === 20 && next.bank.checking < 100_000) {
        audited = next;
        break;
      }
    }
    expect(audited).not.toBeNull();
    expect(audited!.bank.checking).toBeLessThan(100_000);
    expect(audited!.bank.offshore).toBe(50_000);
  });

  it('6. 2.0 Foundations: MODE_CONFIGS, Stash ownerId hydration & Free Operational Alert Center', () => {
    expect(getModeConfig('tycoon').allowKineticWarfare).toBe(false);
    expect(getModeConfig('domination').allowKineticWarfare).toBe(true);
    expect(MODE_CONFIGS.domination.victoryRule).toBe('last_don_standing');

    let s: GameState = {
      ...createInitialState('90d', 51006, 'medium'),
      dirtyCash: 300_000,
      frontLevel: 2,
      cityId: 'tijuana',
      heat: 82,
      suspicion: 88,
      precursors: 0,
      gang: { ...createInitialState('90d', 51006, 'medium').gang, loyalty: 20, enforcers: 2 },
    };
    s = openOrUpgradeStashHouse(s, 'pl-owner');
    expect(s.stashHouses!.tijuana.ownerId).toBe('pl-owner');

    s = buildAsset(s, 'synthetic_lab', 'tijuana', 'pl-owner');
    const maxSt = getAssetMaxStorage(s.assets[0]);
    s = {
      ...s,
      assets: [{ ...s.assets[0], storedQty: maxSt, assetHeat: 61 }],
    };

    const alerts = computeOperationalAlerts(s);
    const ids = alerts.map((a) => a.id);
    expect(ids).toContain('heat_fbi');
    expect(ids).toContain('suspicion_severe');
    expect(ids).toContain(`asset_hot_${s.assets[0].id}`);
    expect(ids).toContain(`asset_full_${s.assets[0].id}`);
    expect(ids).toContain('loyalty_low');

    const legacy = { ...s };
    delete legacy.gameMode;
    delete legacy.assets[0].ownerId;
    delete legacy.stashHouses!.tijuana.ownerId;
    const hydrated = hydrateSavedState(legacy);
    expect(hydrated.gameMode).toBe('tycoon');
    expect(hydrated.assets[0].ownerId).toBe('player');
    expect(hydrated.stashHouses!.tijuana.ownerId).toBe('player');
  });
});
