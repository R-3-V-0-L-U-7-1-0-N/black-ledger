import { describe, expect, it } from 'vitest';
import { STASH_HOUSE_TIERS as UPGRADE_STASH_TIERS } from '../../data/upgrades';
import {
  BANK_ENGINE_RULES,
  breakCD,
  buyBond,
  computeWeightedOffshoreInterestClock,
  depositChecking,
  depositOffshore,
  getOffshoreWireFeeRate,
  openCD,
  processDailyBankTick,
  sellBondEarly,
  unlockOffshore,
  withdrawChecking,
  withdrawOffshore,
} from '../bank';
import { STASH_HOUSE_TIERS as ECONOMY_STASH_TIERS } from '../economy';
import {
  LOAN_SHARK_CONSTANTS,
  getEscalatedFeeRate,
  getLoanSharkRules,
  getLoanSharkStatus,
  normalizeLoanSharkState,
  onDebtRepaidLoanShark,
  processDebtCollectorTick,
} from '../loanShark';
import {
  applyTradeSaturation,
  calculateCustomsRisk,
  decayAllSaturation,
  decayRouteHeat,
  generateCityPrices,
  getCargoMaskingAssessment,
  getCargoUsed,
  getCustomsBribeCost,
  getHeatEffects,
  getNetWorth,
  getSupplyDemandPressure,
  getSyndicateMarketAccessMult,
  getThirstPriceMultiplier,
} from '../market';
import {
  clamp,
  formatUsd,
  getDifficultyConfig,
  isActionCrisisLocked,
  roundTo,
  safeCappedFloor,
  safeDivide,
  safeFinite,
  safeNonNeg,
  safeNonNegInt,
} from '../mathGuards';
import { nextRand, normalizePrngState, randChance, randInt, randRange } from '../prng';
import { createInitialState } from '../turnProcessor';
import { GameState } from '../types';

describe('Phase 1A — Engine Core Math Guards, PRNG, Bank, LoanShark & Market (L3/L4 Seal)', () => {
  it('1. mathGuards sanitizes NaN, Infinity, inverted bounds, zero denominators & crisis locks', () => {
    expect(safeFinite(Number.NaN, 42)).toBe(42);
    expect(safeFinite(Number.POSITIVE_INFINITY, 7)).toBe(7);
    expect(safeNonNeg(-50)).toBe(0);
    expect(safeNonNeg(Number.NaN)).toBe(0);
    expect(safeNonNegInt(12.9)).toBe(12);

    expect(clamp(Number.NaN, 5, 10)).toBe(5);
    expect(clamp(20, 10, 5)).toBe(10);
    expect(clamp(2, 10, 5)).toBe(5);

    expect(roundTo(1.236, 2)).toBe(1.24);
    expect(roundTo(Number.NaN, 2)).toBe(0);

    expect(safeDivide(100, 0, -1)).toBe(-1);
    expect(safeDivide(Number.NaN, 5, 0)).toBe(0);
    expect(safeDivide(10, 4)).toBe(2.5);

    expect(safeCappedFloor(Number.NaN, 500)).toBe(0);
    expect(safeCappedFloor(-100, 500)).toBe(0);
    expect(safeCappedFloor(999.8, 500)).toBe(500);
    expect(safeCappedFloor(125.9, 500)).toBe(125);

    expect(formatUsd(12345.6)).toBe('12,346');
    expect(formatUsd(Number.NaN)).toBe('0');
    expect(getDifficultyConfig(undefined).id).toBe('medium');

    const base = createInitialState('90d', 10101, 'medium');
    expect(isActionCrisisLocked(base)).toBe(false);
    expect(isActionCrisisLocked({ ...base, gameOver: true })).toBe(true);
    expect(
      isActionCrisisLocked({ ...base, council: { ...base.council, electionPending: true } })
    ).toBe(true);
  });

  it('2. prng.ts is bit-for-bit deterministic, uniform in [0,1), and resilient to NaN/Infinity/inverted ranges', () => {
    const s1 = nextRand(20261201);
    const s2 = nextRand(20261201);
    expect(s1).toEqual(s2);
    expect(s1.value).toBeGreaterThanOrEqual(0);
    expect(s1.value).toBeLessThan(1);

    const nanStep = nextRand(Number.NaN);
    const infStep = nextRand(Number.POSITIVE_INFINITY);
    expect(Number.isFinite(nanStep.value)).toBe(true);
    expect(nanStep).toEqual(infStep);
    expect(normalizePrngState(Number.NaN)).toBe(0);

    const inv = randRange(777, 50, 10);
    expect(inv.value).toBeGreaterThanOrEqual(10);
    expect(inv.value).toBeLessThan(50);
    expect(randRange(777, Number.NaN, Number.POSITIVE_INFINITY).value).toBe(0);

    let rng = 123456;
    let sum = 0;
    const N = 1000;
    for (let i = 0; i < N; i++) {
      const r = nextRand(rng);
      rng = r.nextState;
      expect(r.value).toBeGreaterThanOrEqual(0);
      expect(r.value).toBeLessThan(1);
      sum += r.value;

      const ri = randInt(rng, 10, 5);
      expect(ri.value).toBeGreaterThanOrEqual(5);
      expect(ri.value).toBeLessThanOrEqual(10);
      expect(Number.isInteger(ri.value)).toBe(true);
    }
    const mean = sum / N;
    expect(mean).toBeGreaterThan(0.45);
    expect(mean).toBeLessThan(0.55);

    expect(randChance(555, 0).hit).toBe(false);
    expect(randChance(555, 1).hit).toBe(true);
    expect(randChance(555, Number.NaN).hit).toBe(false);
  });

  it('3. loanShark.ts rejects NaN liquid bypass, applies named constants, and executes collector waterfall cleanly', () => {
    const base = createInitialState('90d', 10103, 'medium');
    expect(getEscalatedFeeRate(-5)).toBe(LOAN_SHARK_CONSTANTS.feeTier0);
    expect(getEscalatedFeeRate(1)).toBe(LOAN_SHARK_CONSTANTS.feeTier1);
    expect(getEscalatedFeeRate(4)).toBe(LOAN_SHARK_CONSTANTS.feeTier2Plus);
    expect(getLoanSharkRules(undefined).enabled).toBe(true);

    const corrupted: GameState = {
      ...base,
      dirtyCash: Number.NaN,
      cleanCash: 5_000,
      bank: { ...base.bank, checking: 0 },
    };
    const st = getLoanSharkStatus(corrupted);
    expect(Number.isFinite(st.currentLiquid)).toBe(true);
    expect(st.eligible).toBe(false);

    const norm = normalizeLoanSharkState({
      loansTaken: Number.NaN,
      lastLoanDay: -5,
      collectorDueDay: Number.POSITIVE_INFINITY,
      timesCollected: -2,
    });
    expect(norm).toEqual({ loansTaken: 0, lastLoanDay: 0, collectorDueDay: 0, timesCollected: 0 });

    const withClock: GameState = {
      ...base,
      day: 10,
      loanShark: { loansTaken: 2, lastLoanDay: 4, collectorDueDay: 16, timesCollected: 0 },
    };
    expect(onDebtRepaidLoanShark(withClock, Number.NaN, 4000).collectorDueDay).toBe(16);
    expect(onDebtRepaidLoanShark(withClock, 1000, 3000).collectorDueDay).toBe(22);
    expect(onDebtRepaidLoanShark(withClock, 3000, 0).loansTaken).toBe(0);

    const overdue: GameState = {
      ...base,
      day: 20,
      dirtyCash: 300,
      cleanCash: 400,
      debt: 5_000,
      bank: { ...base.bank, checking: 1_300 },
      loanShark: { loansTaken: 1, lastLoanDay: 8, collectorDueDay: 20, timesCollected: 0 },
    };
    const res = processDebtCollectorTick(overdue);
    expect(res.triggered).toBe(true);
    expect(res.nextState.dirtyCash).toBe(0);
    expect(res.nextState.cleanCash).toBe(100);
    expect(res.nextState.bank.checking).toBe(1_300);
    expect(res.nextState.debt).toBe(4_700);
  });

  it('4. bank.ts guards NaN/negative amounts, enforces offshore clock anti-sniping & settles CDs/Bonds/Offshore cleanly', () => {
    const base = createInitialState('90d', 10104, 'medium');
    expect(getOffshoreWireFeeRate(0)).toBe(0.08);
    expect(getOffshoreWireFeeRate(2)).toBe(BANK_ENGINE_RULES.offshoreTier2FeeRate);
    expect(getOffshoreWireFeeRate(4)).toBe(BANK_ENGINE_RULES.offshoreTier3FeeRate);
    expect(getOffshoreWireFeeRate(Number.NaN)).toBe(0.08);

    expect(computeWeightedOffshoreInterestClock(0, undefined, 100_000, 29)).toBe(29);
    expect(computeWeightedOffshoreInterestClock(1_000, 0, 99_000, 29)).toBe(29);
    expect(computeWeightedOffshoreInterestClock(0, undefined, 100_000, 10)).toBe(0);

    const rich: GameState = {
      ...base,
      cleanCash: 100_000,
      bank: { ...base.bank, checking: 100_000, offshoreUnlocked: true, offshore: 50_000 },
    };
    expect(depositChecking(rich, Number.NaN)).toBe(rich);
    expect(withdrawChecking(rich, -500)).toBe(rich);
    expect(openCD(rich, Number.POSITIVE_INFINITY, 90)).toBe(rich);
    expect(buyBond(rich, 'gov', 500)).toBe(rich);
    expect(depositOffshore(rich, 999)).toBe(rich);
    expect(withdrawOffshore(rich, Number.NaN)).toBe(rich);
    expect(breakCD(rich, 'non-existent')).toBe(rich);
    expect(sellBondEarly(rich, 'non-existent')).toBe(rich);
    expect(unlockOffshore(rich)).toBe(rich);

    let s = openCD(rich, 10_000, 30);
    s = buyBond(s, 'gov', 10_000);
    const maturedDayState: GameState = {
      ...s,
      day: s.day + 30,
      bank: { ...s.bank, lastOffshoreInterestDay: s.day },
    };
    const tick = processDailyBankTick(maturedDayState);
    expect(tick.nextBank.cds.length).toBe(0);
    expect(tick.nextBank.bonds.length).toBe(1);
    expect(tick.bankYieldEarned).toBe(150 + 120 + 100);
    expect(tick.nextBank.offshore).toBe(50_100);
  });

  it('5. market.ts & marketPricing.ts enforce single-source STASH_HOUSE_TIERS and zero NaN/div-by-zero across edge inputs', () => {
    expect(ECONOMY_STASH_TIERS).toBe(UPGRADE_STASH_TIERS);

    expect(getHeatEffects(Number.NaN).tier).toBe('calm');
    expect(getThirstPriceMultiplier(Number.NaN)).toBe(1);
    expect(getSyndicateMarketAccessMult(Number.NaN)).toBe(1);
    expect(getSupplyDemandPressure(0, Number.NaN)).toEqual({
      ratio: 2.5,
      priceMult: 1.18,
      state: 'deficit',
    });
    expect(getSupplyDemandPressure(Number.NaN, 50).state).toBe('deficit');

    const base = createInitialState('90d', 10105, 'medium');
    expect(getCargoUsed({ weed: { qty: Number.NaN, avgCost: 50 } })).toBe(0);

    const satBefore = { bronx: { weed: 0.4 } };
    expect(decayAllSaturation(satBefore, -5)).toEqual(satBefore);
    expect(decayAllSaturation(satBefore, Number.NaN)).toEqual(satBefore);
    expect(decayAllSaturation(satBefore, 2).bronx.weed).toBeLessThan(0.4);

    const rhBefore = { bronx__medellin: 30 };
    expect(decayRouteHeat(rhBefore, -3).bronx__medellin).toBe(30);
    expect(decayRouteHeat(rhBefore, Number.NaN).bronx__medellin).toBe(30);

    expect(applyTradeSaturation(satBefore, 'bronx', 'weed', Number.NaN)).toBe(satBefore);

    const masking = getCargoMaskingAssessment({
      cocaine: { qty: 10, avgCost: 1500 },
      weed: { qty: 60, avgCost: 60 },
    });
    expect(masking.active).toBe(true);
    expect(masking.reductionPct).toBeGreaterThanOrEqual(12);

    const armedTravel: GameState = {
      ...base,
      cityId: 'bronx',
      inventory: { cocaine: { qty: 5, avgCost: 1500 } },
    };
    const risk = calculateCustomsRisk(armedTravel, 'medellin', false);
    const riskBribed = calculateCustomsRisk(armedTravel, 'medellin', true);
    expect(risk).toBeGreaterThanOrEqual(0.03);
    expect(riskBribed).toBeLessThan(risk);
    expect(getCustomsBribeCost(armedTravel, 'medellin')).toBeGreaterThanOrEqual(1000);
    expect(Number.isFinite(getNetWorth({ ...armedTravel, dirtyCash: Number.NaN }))).toBe(true);

    const g1 = generateCityPrices('bronx', {}, null, 20261201, 'medium', true);
    const g2 = generateCityPrices('bronx', {}, null, 20261201, 'medium', true);
    expect(g1).toEqual(g2);
    expect(Object.keys(g1.prices).length).toBe(20);
  });
});
