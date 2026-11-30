import { describe, expect, it } from 'vitest';
import {
  advanceDays,
  createInitialState,
  payDebt,
  sellCommodity,
  takeEmergencyLoan,
} from '../turnProcessor';
import {
  awardReputation,
  computeTradeProfitRp,
  getEffectiveGangBonusCost,
  getEffectiveLobbyCost,
  getReputationEffects,
  normalizeReputationState,
  penalizeReputation,
  reconcileReputationRank,
} from '../reputation';
import { createRaidEncounter, resolveRaidChoice, resolveTrialChoice } from '../combat';
import { REPUTATION_CONSTANTS, REPUTATION_RANKS } from '../../data/reputation';

describe('Reputation & Rank System (Lv.0 Nobody -> Lv.9 Shadow Sovereign)', () => {
  it('defines all 10 ranks with Cartel Boss at Lv.6 and no rival auto-hostility', () => {
    expect(REPUTATION_RANKS.length).toBe(10);
    expect(REPUTATION_RANKS[0].nameEn).toBe('Nobody');
    expect(REPUTATION_RANKS[6].nameEn).toBe('Cartel Boss');
    expect(REPUTATION_RANKS[9].nameEn).toBe('Shadow Sovereign');

    const s = createInitialState('90d', 8001, 'medium');
    expect(normalizeReputationState(s.reputation).rank).toBe(0);
    expect(normalizeReputationState(s.reputation).rp).toBe(0);
  });

  it('prevents buy-sell farming: 0 RP on losses/churn and enforces daily trade RP cap', () => {
    expect(computeTradeProfitRp(0)).toBe(0);
    expect(computeTradeProfitRp(-5000)).toBe(0);
    expect(computeTradeProfitRp(10000)).toBeGreaterThan(0);

    let s = createInitialState('90d', 8002, 'medium');
    const cid = Object.keys(s.prices).find((id) => (s.prices[id]?.demand ?? 0) >= 5)!;
    const marketPrice = s.prices[cid].price;

    // Selling at a loss yields 0 RP
    s = {
      ...s,
      inventory: { [cid]: { qty: 5, avgCost: marketPrice * 2, purity: 1 } },
    };
    s = sellCommodity(s, cid, 5);
    expect(normalizeReputationState(s.reputation).rp).toBe(0);

    // Repeated profitable trades on the same day cap at dailyTradeRpCap (85)
    for (let i = 0; i < 10; i++) {
      s = awardReputation(s, 30, 'ربح', 'profit', { isTradeProfit: true });
    }
    expect(normalizeReputationState(s.reputation).rp).toBe(
      REPUTATION_CONSTANTS.dailyTradeRpCap
    );
  });

  it('enforces Empire Gates for Lv.6 Cartel Boss & Lv.9 Shadow Sovereign and prevents cash-spend jitter', () => {
    let s = createInitialState('90d', 8003, 'medium');
    // Give huge RP (15,000) but no Net Worth / Front / Assets -> capped at Lv.1 Street Hustler
    s = awardReputation(s, 15_000, 'test', 'test', { skipDiffMult: true });
    expect(getReputationEffects(s).rank).toBe(1);

    // Satisfy Lv.6 Cartel Boss gates: $500K NW, Front Lv.3 (idx 2), 1 Asset, 2 Enforcers (from Lv.5 gate)
    s = {
      ...s,
      dirtyCash: 600_000,
      debt: 0,
      frontLevel: 2,
      gang: {
        ...s.gang,
        enforcers: 2,
        combatUnits: { soldiers: 2, sicarios: 0, militia: 0, specops: 0 },
      },
      assets: [
        {
          id: 'a1',
          typeId: 'cannabis_estate',
          cityId: 'chefchaouen',
          commodityId: 'weed',
          tier: 1,
          method: 'standard',
          methodCooldownUntil: 1,
          inputContract: 'standard',
          cycleProgress: 0,
          retoolDaysLeft: 0,
          storedQty: 0,
          storedAvgCost: 0,
          storedPurity: 1,
          assetHeat: 5,
          garrison: 0,
          mothballed: false,
          sealedDaysLeft: 0,
          investedCapEx: 20000,
        },
      ],
    };
    s = reconcileReputationRank(s);
    expect(getReputationEffects(s).rank).toBe(6);
    expect(getReputationEffects(s).rankConfig.nameEn).toBe('Cartel Boss');

    // Spending cash temporarily does NOT cause jitter demotion while RP remains intact
    const spent = reconcileReputationRank({ ...s, dirtyCash: 50_000 });
    expect(getReputationEffects(spent).rank).toBe(6);
  });

  it('applies Snitch mark & -35% RP penalty on Federal Trial Flip and modifies Lobby & Wholesale perks', () => {
    let s = createInitialState('90d', 8004, 'medium');
    s = {
      ...s,
      dirtyCash: 300_000,
      cleanCash: 100_000,
      debt: 0,
      frontLevel: 2,
      gang: {
        ...s.gang,
        enforcers: 3,
        combatUnits: { soldiers: 3, sicarios: 0, militia: 0, specops: 0 },
      },
    };
    s = awardReputation(s, 2200, 'test', 'test', { skipDiffMult: true });
    expect(getReputationEffects(s).rank).toBe(5); // Capo

    const normalLobby = getEffectiveLobbyCost(100_000, s);
    const normalBonus = getEffectiveGangBonusCost(s.gang, 300_000, s);
    expect(normalLobby).toBeLessThan(12_000); // 10% discount at Lv.5
    expect(normalBonus).toBeGreaterThan(0);

    // Trigger Federal Trial Flip
    const withTrial = {
      ...s,
      activeTrial: {
        agency: 'fbi' as const,
        caseStrength: 70,
        bailCost: 10000,
        pleaFine: 20000,
        defenseLegalFee: 10000,
        acquittalChance: 20,
        defenseWinChance: 30,
        seizedCargoValue: 0,
        seizedDirtyCash: 0,
        reasonAr: 'test',
        reasonEn: 'test',
      },
    };
    const res = resolveTrialChoice(withTrial, 'flip', s.rivals[0].id);
    const fxAfterFlip = getReputationEffects(res.nextState);

    expect(fxAfterFlip.isSnitch).toBe(true);
    expect(fxAfterFlip.rp).toBeLessThan(1500);
    expect(fxAfterFlip.rank).toBeLessThan(5); // Real reputation drop!
    expect(fxAfterFlip.wholesaleSaleBonus).toBeLessThan(0);
    expect(getEffectiveLobbyCost(100_000, res.nextState)).toBeGreaterThan(normalLobby);
  });

  it('awards debt-free milestone once, penalizes Loan Shark, and awards international smuggle RP only with >= 25w cargo', () => {
    let s = createInitialState('90d', 8005, 'medium');
    s = { ...s, dirtyCash: 50_000 };

    // Pay off debt completely -> debt_free milestone (+65 RP)
    s = payDebt(s, s.debt);
    expect(normalizeReputationState(s.reputation).rp).toBe(65);

    // Loan Shark -> -25 RP penalty
    s = takeEmergencyLoan(s);
    expect(normalizeReputationState(s.reputation).rp).toBe(40);

    // International flight with EMPTY bag -> 0 smuggling RP
    const emptyFlight = advanceDays(s, 2, 'medellin', false);
    expect(normalizeReputationState(emptyFlight.reputation).rp).toBe(40);

    // International flight with >= 25w cargo (no raid) -> earns smuggling RP + milestone
    const loaded = {
      ...s,
      heat: 0,
      inventory: { weed: { qty: 20, avgCost: 30, purity: 1 } }, // 30w >= 25w
    };
    const smuggled = advanceDays(loaded, 2, 'chefchaouen', true);
    if (!smuggled.activeRaid) {
      expect(normalizeReputationState(smuggled.reputation).rp).toBeGreaterThan(40);
    }

    // Firefight win awards RP
    let combatState = createInitialState('90d', 8006, 'medium');
    combatState = {
      ...combatState,
      activeRaid: {
        ...createRaidEncounter(combatState, 'police', 't', 't'),
        firefightChance: 100,
      },
    };
    const fought = resolveRaidChoice(combatState, 'firefight');
    expect(normalizeReputationState(fought.nextState.reputation).rp).toBeGreaterThanOrEqual(110);
  });

  it('scales Legendary RP gain by 1.45x and penalizeReputation never goes below 0', () => {
    let leg = createInitialState('90d', 8007, 'legendary');
    leg = awardReputation(leg, 100, 'test', 'test');
    expect(normalizeReputationState(leg.reputation).rp).toBe(145);

    leg = penalizeReputation(leg, { flatPenalty: 9999, reasonAr: 'x', reasonEn: 'x' });
    expect(normalizeReputationState(leg.reputation).rp).toBe(0);
    expect(getReputationEffects(leg).rank).toBe(0);
  });
});
