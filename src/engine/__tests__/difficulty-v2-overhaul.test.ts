import { describe, expect, it } from 'vitest';
import { DIFFICULTY_CONFIGS } from '../../data/difficulty';
import { normalizeGangState } from '../../data/upgrades';
import { withdrawChecking } from '../bank';
import { getBulkTenderPreview, refreshBulkTenders } from '../bulkMarket';
import { createRaidEncounter } from '../combat';
import { computeEmpireAnalytics } from '../ledgerAnalytics';
import { generateCityPrices, getCustomsBribeCost } from '../market';
import { applyMarketShareGain, processDailyMonopolyTick, setCityCartelPolicy } from '../monopoly';
import { computeMathXRay } from '../sandbox';
import { advanceDays, createInitialState, launderMoney } from '../turnProcessor';
import { GameState } from '../types';
import { executeFamilyExtort } from '../underworld';
import { getEffectiveDailyLaunderCap } from '../worldEvents';

describe('Difficulty 2.0 Overhaul — Realistic Systemic Scaling Across Easy, Medium, Hard & Legendary', () => {
  it('1. Strict monotonicity across all 4 tiers while preserving 1.0 baseline on Medium', () => {
    const { easy, medium, hard, legendary } = DIFFICULTY_CONFIGS;

    expect(medium.demandMult).toBe(1.0);
    expect(medium.raidHeatThreshold).toBe(55);
    expect(medium.auditThreshold).toBe(65);
    expect(medium.heatCoolMult).toBe(1.0);
    expect(medium.suspicionMult).toBe(1.0);
    expect(medium.launderCapMult).toBe(1.0);
    expect(medium.bribeCostMult).toBe(1.0);
    expect(medium.wantedGainMult).toBe(1.0);
    expect(medium.warAggressionMult).toBe(1.0);
    expect(medium.upkeepMult).toBe(1.0);

    expect(easy.raidHeatThreshold).toBeGreaterThan(medium.raidHeatThreshold);
    expect(medium.raidHeatThreshold).toBeGreaterThan(hard.raidHeatThreshold);
    expect(hard.raidHeatThreshold).toBeGreaterThan(legendary.raidHeatThreshold);
    expect(legendary.raidHeatThreshold).toBe(40);

    expect(easy.auditThreshold).toBeGreaterThan(legendary.auditThreshold);
    expect(legendary.auditThreshold).toBe(50);

    expect(easy.heatCoolMult).toBeGreaterThan(legendary.heatCoolMult);
    expect(legendary.bribeCostMult).toBeGreaterThan(easy.bribeCostMult);
    expect(legendary.upkeepMult).toBeGreaterThan(easy.upkeepMult);
    expect(legendary.warAggressionMult).toBeGreaterThan(easy.warAggressionMult);
  });

  it('2. Market Demand Coupling: Legendary reduces BOTH stock & demand proportionally (eliminating reverse price-inflation bug)', () => {
    let seed = 99501;
    let pEasy = generateCityPrices('miami', {}, null, seed, 'easy').prices.cocaine;
    for (let sd = 99501; sd < 99550; sd++) {
      const cand = generateCityPrices('miami', {}, null, sd, 'easy').prices.cocaine;
      if (cand.status === 'normal' && cand.stock > 5) {
        seed = sd;
        pEasy = cand;
        break;
      }
    }
    const pLeg = generateCityPrices('miami', {}, null, seed, 'legendary').prices.cocaine;
    expect(pLeg.maxStock).toBeLessThan(pEasy.maxStock);
    expect(pLeg.maxDemand).toBeLessThan(pEasy.maxDemand);
    expect(pLeg.price).toBeLessThanOrEqual(Math.round(pEasy.price * 1.05));
  });

  it('3. Proactive Heat/Raids, Slower Cooling & Pricier Bribes on Legendary vs Easy', () => {
    const easyInit = createInitialState('90d', 99502, 'easy');
    const legInit = createInitialState('90d', 99502, 'legendary');
    const easyBase: GameState = {
      ...easyInit,
      cityId: 'bronx',
      heat: 45,
      dirtyCash: 200_000,
      gang: normalizeGangState({ ...normalizeGangState(easyInit.gang), hasLawyer: true }),
      inventory: { cocaine: { qty: 20, avgCost: 1000, purity: 1 } },
    };
    const legBase: GameState = {
      ...legInit,
      cityId: 'bronx',
      heat: 45,
      dirtyCash: 200_000,
      gang: normalizeGangState({ ...normalizeGangState(legInit.gang), hasLawyer: true }),
      inventory: { cocaine: { qty: 20, avgCost: 1000, purity: 1 } },
    };

    const xrayEasy = computeMathXRay(easyBase, 'player');
    const xrayLeg = computeMathXRay(legBase, 'player');
    expect(xrayEasy.tonightRaidProbPct).toBe(0);
    expect(xrayLeg.tonightRaidProbPct).toBeGreaterThan(0);
    expect(xrayLeg.dailyHeatDecay).toBeLessThan(xrayEasy.dailyHeatDecay);

    expect(getCustomsBribeCost(legBase, 'tokyo')).toBeGreaterThan(getCustomsBribeCost(easyBase, 'tokyo'));
    const raidEasy = createRaidEncounter(easyBase, 'fbi', 'ar', 'en', 'player');
    const raidLeg = createRaidEncounter(legBase, 'fbi', 'ar', 'en', 'player');
    expect(raidLeg.bribeCost).toBeGreaterThan(raidEasy.bribeCost);
    expect(raidLeg.bribeChance).toBeLessThan(raidEasy.bribeChance);
  });

  it('4. Financial Pressure & Exact Reconciliation: Laundering Cap, Suspicion Gain & Upkeep Scale Across Engine + Analytics + XRay', () => {
    const easyS: GameState = {
      ...createInitialState('90d', 99503, 'easy'),
      frontLevel: 2,
      cargoLevel: 2,
      dirtyCash: 200_000,
      heat: 85,
      suspicion: 0,
      bank: { checking: 50_000, offshore: 0, offshoreUnlocked: false, cds: [], bonds: [] },
    };
    const legS: GameState = {
      ...createInitialState('90d', 99503, 'legendary'),
      frontLevel: 2,
      cargoLevel: 2,
      dirtyCash: 200_000,
      heat: 85,
      suspicion: 0,
      bank: { checking: 50_000, offshore: 0, offshoreUnlocked: false, cds: [], bonds: [] },
    };

    const capEasy = getEffectiveDailyLaunderCap(easyS);
    const capLeg = getEffectiveDailyLaunderCap(legS);
    expect(capLeg).toBeLessThan(capEasy);
    const overCapAmt = capEasy + 40_000;
    const launEasy = launderMoney({ ...easyS, dirtyCash: overCapAmt + 10_000 }, overCapAmt);
    const launLeg = launderMoney({ ...legS, dirtyCash: overCapAmt + 10_000 }, overCapAmt);
    expect(launLeg.suspicion).toBeGreaterThan(launEasy.suspicion);
    expect(launLeg.suspicion).toBeGreaterThan(0);

    const wEasy = withdrawChecking(easyS, 15_000);
    const wLeg = withdrawChecking(legS, 15_000);
    expect(wLeg.suspicion).toBeGreaterThan(wEasy.suspicion);

    const anLeg = computeEmpireAnalytics(legS, 'player');
    const xrLeg = computeMathXRay(legS, 'player');
    expect(anLeg.burn.dailyFixedUpkeep).toBe(xrLeg.dailyUpkeepTotal);
    expect(anLeg.burn.dailyFixedUpkeep).toBeGreaterThan(
      computeEmpireAnalytics(easyS, 'player').burn.dailyFixedUpkeep
    );

    const auditLeg: GameState = { ...legS, heat: 10, suspicion: 55, cleanCash: 50_000 };
    let auditHit = false;
    for (let sd = 99600; sd < 99640; sd++) {
      const nxt = advanceDays({ ...auditLeg, prngState: sd }, 1);
      if (nxt.suspicion <= 20) {
        auditHit = true;
        break;
      }
    }
    expect(auditHit).toBe(true);
  });

  it('5. Bulk Risk, Monopoly Scrutiny & underworld.ts ENFORCER_TIERS.multiplier regression check', () => {
    const easyB = refreshBulkTenders(createInitialState('90d', 99504, 'easy'), true);
    const legB = refreshBulkTenders(createInitialState('90d', 99504, 'legendary'), true);
    const t0 = easyB.bulkMarket!.tenders[0];
    const prevEasy = getBulkTenderPreview(easyB, t0, true);
    const prevLeg = getBulkTenderPreview({ ...legB, bulkMarket: easyB.bulkMarket }, t0, true);
    expect(prevLeg.effectiveRiskPct).toBeGreaterThan(prevEasy.effectiveRiskPct);
    expect(prevLeg.escortFee).toBeGreaterThan(prevEasy.escortFee);

    const mc = applyMarketShareGain({}, 'miami', 'cocaine', 'player', 90);
    const sqEasy = setCityCartelPolicy({ ...easyB, marketControl: mc }, 'miami', 'squeeze');
    const sqLeg = setCityCartelPolicy({ ...legB, marketControl: mc }, 'miami', 'squeeze');
    expect(processDailyMonopolyTick(sqLeg, 'player').scrutinyWpDelta).toBeGreaterThan(
      processDailyMonopolyTick(sqEasy, 'player').scrutinyWpDelta
    );

    const armed: GameState = {
      ...createInitialState('90d', 99505, 'medium'),
      gang: normalizeGangState({
        ...normalizeGangState(createInitialState('90d', 99505, 'medium').gang),
        enforcerTier: 3,
        combatUnits: { soldiers: 4, sicarios: 2, militia: 0, specops: 0 },
      }),
    };
    const ext = executeFamilyExtort(armed, 'marco');
    expect(ext.dirtyCash).toBeGreaterThan(armed.dirtyCash);
  });
});
