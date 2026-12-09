import { CITY_MAP } from '../data/cities';
import { COMMODITY_MAP } from '../data/commodities';
import {
  COMBAT_RANKS,
  COMBAT_RANK_MAP,
  ENFORCER_TIERS,
  WEAPON_CATALOG,
  WEAPON_MAP,
  normalizeGangState,
} from '../data/upgrades';
import { normalizeHeatOpsState } from './heatOps';
import { recordLedger } from './ledger';
import {
  LOCAL_FORCE_CONSTANTS,
  canDeployHeavyWeapons,
  clampGarrisonAllocations,
  computeLocalCombatUnits,
  getWeaponConditionMultiplier,
} from './localForce';
import {
  decayAllSaturation,
  decayRouteHeat,
  generateCityPrices,
  getCargoUsed,
  getNetWorth,
} from './market';
import {
  clamp,
  formatUsd,
  getDifficultyConfig,
  roundTo,
  safeDivide,
  safeNonNeg,
  safeNonNegInt,
} from './mathGuards';
import { buildWorldMarketContext } from './monopoly';
import { nextRand } from './prng';
import { getReputationEffects } from './reputation';
import {
  CombatRankId,
  GameState,
  LegalCase,
  RaidEncounter,
  RunnerRankId,
  WeaponId,
  WeaponStock,
} from './types';
import { evaluateVictoryGoalStatus } from './victory';
import { addWantedPoints, getAgencySuppression, recordMoleIntercept } from './wanted';

/** Named combat, escape, raid, attrition & trial constants (zero inline magic numbers). */
export const COMBAT_CONSTANTS = {
  lawyerDiscountMult: 0.65,
  minLoyaltyFloor: 5,
  escape: {
    baseChanceFbi: 22,
    baseChancePolice: 40,
    diffBonusEasy: 8,
    diffPenaltyHard: -6,
    diffPenaltyLegendary: -12,
    driverBonus: 22,
    safeHouseBonus: 15,
    fakePassportBonus: 13,
    escapeVehicleBonus: 13,
    heatPenaltyStart: 55,
    heatPenaltyStep: 5,
    heatPenaltyMax: 9,
    zeroCargoBonus: 8,
    heavyCargoThreshold: 150,
    heavyCargoStep: 60,
    heavyCargoPenaltyMax: 8,
    lowPoliceMultThreshold: 1.0,
    lowPoliceBonus: 5,
    extremePoliceMultThreshold: 1.8,
    extremePolicePenalty: 8,
    highPoliceMultThreshold: 1.45,
    highPolicePenalty: 4,
    runnersPerBonus: 2,
    runnersBonusMax: 8,
    minChance: 8,
    maxChance: 92,
    cashLossFullKit: 0.25,
    cashLossPartialKit: 0.35,
    cashLossNoKit: 0.45,
    heatRelief: 30,
    wpGainFbi: 55,
    wpGainPolice: 25,
  },
  raid: {
    fbiMinSeverity: 5,
    fbiMaxSeverity: 10,
    fbiSeverityDivisor: 10,
    policeMinSeverity: 2,
    policeMaxSeverity: 6,
    policeSeverityDivisor: 16,
    fbiWealthScaleMax: 1400,
    fbiWealthScaleCoeff: 7.5,
    policeWealthScaleMax: 180,
    policeWealthScaleCoeff: 2.3,
    fbiBasePower: 75,
    fbiPowerPerSeverity: 30,
    policeBasePower: 18,
    policePowerPerSeverity: 16,
    minFirefightChance: 8,
    maxFirefightChance: 96,
    underpoweredBaseChance: 12,
    underpoweredSlope: 58,
    overpoweredBaseChance: 70,
    overpoweredSlope: 28,
    fbiBribeBase: 45_000,
    fbiBribePerSeverity: 16_000,
    fbiBribeWealthCap: 350_000,
    fbiBribeWealthRate: 0.03,
    policeBribeBase: 8_000,
    policeBribePerSeverity: 3_500,
    policeBribeWealthCap: 60_000,
    policeBribeWealthRate: 0.01,
    fbiBailBase: 28_000,
    fbiBailPerSeverity: 9_000,
    fbiBailWealthCap: 280_000,
    fbiBailWealthRate: 0.025,
    policeBailBase: 5_000,
    policeBailPerSeverity: 2_000,
    policeBailWealthCap: 45_000,
    policeBailWealthRate: 0.008,
    bribeBaseChanceFbi: 60,
    bribeBaseChancePolice: 88,
    bribeDiffBonusEasy: 6,
    bribeDiffPenaltyHard: -6,
    bribeDiffPenaltyLegendary: -12,
    bribeMinChance: 25,
    bribeMaxChance: 95,
    bribeHeatRelief: 40,
    bribeHeatMin: 10,
    fbiWinHeatFloor: 88,
    fbiWinHeatAdd: 6,
    policeWinHeatCap: 82,
    policeWinHeatAdd: 18,
    fbiWinImmunityDays: 4,
    policeWinImmunityDays: 3,
    fbiWinWpBase: 130,
    policeWinWpBase: 60,
    fbiWinUnderworldDelta: -120,
    policeWinUnderworldDelta: -70,
    fbiWinRpReward: 140,
    policeWinRpReward: 60,
    firstFirefightMilestoneRp: 50,
    firefightRpWindowDays: 5,
  },
  fallGuy: {
    fbiMaxCostFloor: 420_000,
    fbiMaxCostWealthRate: 0.14,
    fbiMinCost: 35_000,
    fbiBailScale: 0.65,
    fbiWealthRate: 0.035,
    policeMaxCostFloor: 120_000,
    policeMaxCostWealthRate: 0.06,
    policeMinCost: 5_000,
    policeWealthRate: 0.015,
    fbiHighSevThreshold: 8,
    policeHighSevThreshold: 5,
    fbiHighLoyaltyHit: 44,
    fbiStdLoyaltyHit: 36,
    policeHighLoyaltyHit: 30,
    policeStdLoyaltyHit: 24,
    richPlayerNetWorthGate: 500_000,
    heatRelief: 35,
    heatMin: 15,
    wpReduction: 180,
    underworldPenalty: -120,
  },
  attrition: {
    baseWearFbi: 16,
    baseWearPolice: 10,
    mitigationWearFactor: 0.6,
    minEffectiveWear: 6,
    wearRatioBase: 0.45,
    wearRatioSpan: 0.55,
    minWeaponWear: 4,
    breakConditionThreshold: 35,
    criticalConditionThreshold: 15,
    criticalBreakChance: 0.75,
    wornBreakChance: 0.45,
    brokenWeaponShare: 0.25,
    eliteSurviveMin: 2.0,
    eliteSurviveChance: 0.45,
    dropChanceWin: 0.45,
    dropChanceLoss: 0.72,
    winLoyaltyLossBase: 3,
    winLoyaltyLossCap: 12,
    lossLoyaltyLossBase: 8,
    lossLoyaltyLossCap: 20,
    loyaltyPerCasualty: 2,
  },
  trial: {
    policeSeizeDirtyRatio: 0.35,
    baseCaseFbi: 45,
    baseCasePolice: 28,
    caseHeatWeight: 0.35,
    caseSuspWeight: 0.32,
    caseCargoMaxBonus: 25,
    caseFrontShieldPerLv: 5,
    caseLawyerBonus: 20,
    caseMinStrength: 12,
    caseMaxStrength: 95,
    bailMin: 3_500,
    bailMax: 60_000,
    bailBase: 4_000,
    bailCargoRate: 0.12,
    bailHeatRate: 80,
    pleaMin: 15_000,
    pleaLiquidRate: 0.35,
    pleaCargoRate: 0.15,
    defenseFeeFbi: 18_000,
    defenseFeePolice: 4_000,
    acquittalBase: 50,
    acquittalLawyerBonus: 24,
    acquittalNoCargoBonus: 22,
    acquittalCargoPenalty: -12,
    acquittalSuspWeight: 0.45,
    acquittalHeatWeight: 0.18,
    acquittalMin: 12,
    acquittalMax: 88,
    defenseLawyerBonus: 12,
    defenseMin: 10,
    defenseMax: 86,
    arrestWpFbi: 260,
    arrestWpPolice: 120,
    policeBailHeatRelief: 30,
    policeBailHeatFloor: 15,
    policeAcqHeatRelief: 35,
    policeAcqHeatFloor: 10,
    policeAcqSuspRelief: 10,
    policeDeniedFineMax: 2_500,
    policeDetentionDays: 3,
    policeDeniedHeatFloor: 20,
    policeDetentionHeatFloor: 18,
    pleaPrisonDays: 5,
    pleaHeatFloor: 20,
    pleaSuspicionReset: 15,
    flipFineShare: 0.25,
    flipCustodyDays: 2,
    flipRivalWealthRetention: 0.72,
    flipRivalMinNetWorth: 5_000,
    flipRivalMinCash: 2_000,
    flipDisruptDays: 5,
    flipOtherRivalRelDrop: 20,
    flipWpReduction: 220,
    flipUnderworldPenalty: -280,
    flipGrievanceDays: 15,
    flipGrievanceCap: 40,
    flipLoyaltyLoss: 35,
    flipHeatFloor: 15,
    flipSuspicionReset: 10,
    defenseAcqHeatFloor: 22,
    defenseAcqSuspicionReset: 10,
    defenseAcqRpReward: 90,
    defenseAcqRpWindowDays: 7,
    offshoreSafetyNetMin: 10_000,
    convictionPrisonDays: 10,
    convictionHeatFloor: 20,
    convictionSuspicionReset: 10,
    convictionWpGain: 220,
  },
} as const;

export interface WeaponAssignment {
  rankId: CombatRankId;
  weaponId: WeaponId;
  count: number;
  ammoPerFight: number;
  condition: number;
  firepower: number;
}

export interface CombatDeployment {
  totalFirepower: number;
  totalFighters: number;
  armedFighters: number;
  unarmedFighters: number;
  unloadedWeapons: number;
  jammedWeapons: number;
  hqLockedWeapons: number;
  canUseHeavy: boolean;
  divisionMult: number;
  assignments: WeaponAssignment[];
}

const CASUALTY_RANK_ORDER: readonly CombatRankId[] = [
  'soldiers',
  'sicarios',
  'militia',
  'specops',
];

/**
 * Top-Down Tactical Weapon Assignment:
 * Strongest ready weapons go to the HIGHEST available combat rank first
 * (SpecOps -> Militia -> Sicarios -> Soldiers). Delegates heavy-transit, condition curve,
 * and remote garrison deduction to the single-source `localForce.ts` module.
 */
export function computeCombatDeployment(state: GameState): CombatDeployment {
  const norm = normalizeGangState(state.gang);
  const canUseHeavy = canDeployHeavyWeapons(state);
  const divisionMult = ENFORCER_TIERS[norm.enforcerTier - 1]?.multiplier ?? 1.0;

  const weaponsDesc = [...WEAPON_CATALOG].sort((a, b) => b.firepower - a.firepower);
  const readyPools: { id: WeaponId; remaining: number; condMult: number; condition: number }[] = [];
  let unloadedWeapons = 0;
  let jammedWeapons = 0;
  let hqLockedWeapons = 0;

  for (const w of weaponsDesc) {
    const st = norm.arsenal[w.id];
    const qty = safeNonNegInt(st?.qty);
    if (!st || qty <= 0) continue;
    if (!w.portable && !canUseHeavy) {
      hqLockedWeapons += qty;
      continue;
    }
    if (st.condition <= LOCAL_FORCE_CONSTANTS.jammedConditionMax) {
      jammedWeapons += qty;
      continue;
    }

    const ammoSupported = Math.floor(safeNonNeg(st.ammo) / Math.max(1, w.ammoPerFight));
    const readyCount = Math.min(qty, ammoSupported);
    if (qty > readyCount) {
      unloadedWeapons += qty - readyCount;
    }
    if (readyCount > 0) {
      readyPools.push({
        id: w.id,
        remaining: readyCount,
        condMult: getWeaponConditionMultiplier(st.condition),
        condition: st.condition,
      });
    }
  }

  const { localCombat } = computeLocalCombatUnits(state);
  const ranksDesc = [...COMBAT_RANKS].sort((a, b) => b.rankLevel - a.rankLevel);
  const assignments: WeaponAssignment[] = [];
  let rawFirepower = 0;
  let totalFighters = 0;
  let armedFighters = 0;

  for (const rank of ranksDesc) {
    let fightersLeft = safeNonNegInt(localCombat[rank.id]);
    totalFighters += fightersLeft;
    if (fightersLeft <= 0) continue;

    for (const pool of readyPools) {
      if (fightersLeft <= 0) break;
      if (pool.remaining <= 0) continue;

      const assignCount = Math.min(fightersLeft, pool.remaining);
      const wCfg = WEAPON_MAP[pool.id];
      const unitPower =
        (rank.baseFirepower + wCfg.firepower * pool.condMult * rank.weaponSynergy) *
        divisionMult;

      assignments.push({
        rankId: rank.id,
        weaponId: pool.id,
        count: assignCount,
        ammoPerFight: wCfg.ammoPerFight,
        condition: pool.condition,
        firepower: Math.round(assignCount * unitPower),
      });

      rawFirepower += assignCount * unitPower;
      fightersLeft -= assignCount;
      pool.remaining -= assignCount;
      armedFighters += assignCount;
    }

    if (fightersLeft > 0) {
      rawFirepower +=
        fightersLeft *
        rank.baseFirepower *
        LOCAL_FORCE_CONSTANTS.unarmedFighterPowerScale *
        divisionMult;
    }
  }

  return {
    totalFirepower: Math.round(rawFirepower),
    totalFighters,
    armedFighters,
    unarmedFighters: Math.max(0, totalFighters - armedFighters),
    unloadedWeapons,
    jammedWeapons,
    hqLockedWeapons,
    canUseHeavy,
    divisionMult,
    assignments,
  };
}

export function getActiveFirepower(state: GameState): number {
  return computeCombatDeployment(state).totalFirepower;
}

export function getEscapeChance(state: GameState, isFBI: boolean): number {
  const esc = COMBAT_CONSTANTS.escape;
  const diff = getDifficultyConfig(state.difficulty);
  const norm = normalizeGangState(state.gang);
  const city = CITY_MAP[state.cityId];
  const cargoUsed = getCargoUsed(state.inventory);

  let chance: number = isFBI ? esc.baseChanceFbi : esc.baseChancePolice;

  if (diff.id === 'easy') chance += esc.diffBonusEasy;
  else if (diff.id === 'hard') chance += esc.diffPenaltyHard;
  else if (diff.id === 'legendary') chance += esc.diffPenaltyLegendary;

  if (norm.hasDriver) chance += esc.driverBonus;
  if (norm.hasSafeHouse) chance += esc.safeHouseBonus;
  if (norm.hasFakePassport) chance += esc.fakePassportBonus;
  if (norm.hasEscapeVehicle) chance += esc.escapeVehicleBonus;

  const heatPenalty = Math.min(
    esc.heatPenaltyMax,
    Math.max(0, Math.floor((safeNonNeg(state.heat) - esc.heatPenaltyStart) / esc.heatPenaltyStep))
  );
  chance -= heatPenalty;

  if (cargoUsed <= 0) {
    chance += esc.zeroCargoBonus;
  } else if (cargoUsed > esc.heavyCargoThreshold && !norm.hasDriver && !norm.hasEscapeVehicle) {
    chance -= Math.min(
      esc.heavyCargoPenaltyMax,
      Math.floor((cargoUsed - esc.heavyCargoThreshold) / esc.heavyCargoStep)
    );
  }

  const policeMult = city?.policeMult ?? 1.0;
  if (policeMult < esc.lowPoliceMultThreshold) chance += esc.lowPoliceBonus;
  else if (policeMult >= esc.extremePoliceMultThreshold) chance -= esc.extremePolicePenalty;
  else if (policeMult >= esc.highPoliceMultThreshold) chance -= esc.highPolicePenalty;

  chance += Math.min(esc.runnersBonusMax, Math.floor(norm.runners / esc.runnersPerBonus));

  return clamp(Math.round(chance), esc.minChance, esc.maxChance);
}

/** Single Source of Truth for NaN-safe accessible liquid funds (Dirty + Clean + Bank Checking). */
export function getTotalLiquidFunds(state: GameState): number {
  return (
    safeNonNeg(state.dirtyCash) +
    safeNonNeg(state.cleanCash) +
    safeNonNeg(state.bank?.checking)
  );
}

/**
 * NaN-safe waterfall deduction across Dirty -> Clean -> Bank Checking.
 * Returns `null` if `cost` is non-finite, negative, or exceeds accessible liquid funds.
 */
export function spendCashOrChecking(
  state: GameState,
  cost: number
): {
  dirtyCash: number;
  cleanCash: number;
  checking: number;
  usedFromChecking: number;
} | null {
  if (!Number.isFinite(cost) || cost < 0) return null;
  let dirtyCash = safeNonNeg(state.dirtyCash);
  let cleanCash = safeNonNeg(state.cleanCash);
  let checking = safeNonNeg(state.bank?.checking);
  if (dirtyCash + cleanCash + checking < cost) return null;

  let rem = cost;
  let usedFromChecking = 0;

  if (dirtyCash >= rem) {
    dirtyCash -= rem;
    rem = 0;
  } else {
    rem -= dirtyCash;
    dirtyCash = 0;
  }

  if (rem > 0) {
    if (cleanCash >= rem) {
      cleanCash -= rem;
      rem = 0;
    } else {
      rem -= cleanCash;
      cleanCash = 0;
    }
  }

  if (rem > 0) {
    usedFromChecking = Math.min(checking, rem);
    checking = Math.max(0, checking - rem);
  }

  return { dirtyCash, cleanCash, checking, usedFromChecking };
}

/** Pure helper: pays up to `available` liquid funds and rolls any remaining fee into Debt. */
export function splitCashOrDebt(
  state: GameState,
  totalFee: number
): {
  paidCash: number;
  unpaidDebt: number;
  dirtyCash: number;
  cleanCash: number;
  checking: number;
} {
  const fee = safeNonNeg(totalFee);
  const available = getTotalLiquidFunds(state);
  const paidCash = Math.min(available, fee);
  const unpaidDebt = Math.max(0, fee - paidCash);
  const paid = paidCash > 0 ? spendCashOrChecking(state, paidCash) : null;
  return {
    paidCash,
    unpaidDebt,
    dirtyCash: paid ? paid.dirtyCash : safeNonNeg(state.dirtyCash),
    cleanCash: paid ? paid.cleanCash : safeNonNeg(state.cleanCash),
    checking: paid ? paid.checking : safeNonNeg(state.bank?.checking),
  };
}

/** Pure helper: trims heaviest pocket items minimally when losing Runners shrinks cargo capacity. */
export function trimExcessInventoryToCapacity(
  inventory: GameState['inventory'],
  maxCapacity: number
): GameState['inventory'] {
  const nextInv = { ...inventory };
  let excess = roundTo(getCargoUsed(nextInv) - safeNonNeg(maxCapacity), 2);
  if (excess <= 0) return nextInv;

  const idsByWeightDesc = Object.keys(nextInv).sort(
    (a, b) => (COMMODITY_MAP[b]?.weight ?? 1) - (COMMODITY_MAP[a]?.weight ?? 1)
  );
  for (const cid of idsByWeightDesc) {
    if (excess <= 0) break;
    const inv = nextInv[cid];
    const w = COMMODITY_MAP[cid]?.weight ?? 1;
    if (!inv || inv.qty <= 0 || w <= 0) continue;
    const needUnits = Math.min(inv.qty, Math.ceil(excess / w));
    if (needUnits <= 0) continue;
    excess = roundTo(excess - needUnits * w, 2);
    const rem = inv.qty - needUnits;
    if (rem <= 0) delete nextInv[cid];
    else nextInv[cid] = { ...inv, qty: rem };
  }
  return nextInv;
}

/** Single Source of Truth for Fall Guy settlement cost (prevents double lawyer-discount drift). */
export function computeFallGuySettlementCost(
  isFBI: boolean,
  rawBail: number,
  netWorth: number,
  lawyerDiscount: number,
  fbiProfileMult: number
): number {
  const fg = COMBAT_CONSTANTS.fallGuy;
  const nw = safeNonNeg(netWorth);
  const bail = safeNonNeg(rawBail);
  const base = isFBI
    ? Math.min(
        Math.max(fg.fbiMaxCostFloor, nw * fg.fbiMaxCostWealthRate),
        Math.max(fg.fbiMinCost, bail * fg.fbiBailScale + nw * fg.fbiWealthRate)
      )
    : Math.min(
        Math.max(fg.policeMaxCostFloor, nw * fg.policeMaxCostWealthRate),
        Math.max(fg.policeMinCost, bail + nw * fg.policeWealthRate)
      );
  return Math.round(base * lawyerDiscount * fbiProfileMult);
}

export interface FallGuyAssessment {
  eligible: boolean;
  cost: number;
  loyaltyHit: number;
  summaryAr: string;
  summaryEn: string;
  reasonIfLockedAr: string;
  reasonIfLockedEn: string;
  sacrificeCombat: Partial<Record<CombatRankId, number>>;
  sacrificeRunners: Partial<Record<RunnerRankId, number>>;
}

export function evaluateFallGuy(
  state: GameState,
  raid: RaidEncounter,
  actorId: string = 'player'
): FallGuyAssessment {
  const fg = COMBAT_CONSTANTS.fallGuy;
  const norm = normalizeGangState(state.gang);
  const netWorth = getNetWorth(state, actorId);
  const lawyerDisc = norm.hasLawyer ? COMBAT_CONSTANTS.lawyerDiscountMult : 1.0;
  const isFBI = raid.agency === 'fbi';
  const severity = safeNonNeg(raid.severity);
  const fbiProfileMult = isFBI ? getReputationEffects(state, actorId).federalScrutinyMult : 1.0;
  const diff = getDifficultyConfig(state.difficulty);

  // Reconstruct rawBail safely if raid.fallGuyCost wasn't pre-computed so lawyerDisc is NEVER applied twice!
  const reconstructedRawBail = safeDivide(
    safeNonNeg(raid.bailCost),
    lawyerDisc * diff.bribeCostMult,
    safeNonNeg(raid.bailCost)
  );
  const cost =
    raid.fallGuyCost ??
    computeFallGuySettlementCost(isFBI, reconstructedRawBail, netWorth, lawyerDisc, fbiProfileMult);

  const loyaltyHit =
    raid.fallGuyLoyaltyHit ??
    (isFBI
      ? severity >= fg.fbiHighSevThreshold
        ? fg.fbiHighLoyaltyHit
        : fg.fbiStdLoyaltyHit
      : severity >= fg.policeHighSevThreshold
      ? fg.policeHighLoyaltyHit
      : fg.policeStdLoyaltyHit);

  const totalFunds = getTotalLiquidFunds(state);
  const sacrificeCombat: Partial<Record<CombatRankId, number>> = {};
  const sacrificeRunners: Partial<Record<RunnerRankId, number>> = {};

  const pickUnits = (
    needed: number,
    combatOrder: CombatRankId[],
    runnerOrder: RunnerRankId[]
  ): boolean => {
    let rem = needed;
    for (const rId of runnerOrder) {
      if (rem <= 0) break;
      const avail = safeNonNegInt(norm.runnerUnits[rId]);
      if (avail > 0) {
        const take = Math.min(rem, avail);
        sacrificeRunners[rId] = (sacrificeRunners[rId] || 0) + take;
        rem -= take;
      }
    }
    for (const cId of combatOrder) {
      if (rem <= 0) break;
      const avail = safeNonNegInt(norm.combatUnits[cId]);
      if (avail > 0) {
        const take = Math.min(rem, avail);
        sacrificeCombat[cId] = (sacrificeCombat[cId] || 0) + take;
        rem -= take;
      }
    }
    return rem <= 0;
  };

  let hasPersonnel = false;
  let summaryAr = '';
  let summaryEn = '';
  let lockAr = '';
  let lockEn = '';

  if (!isFBI && severity < fg.policeHighSevThreshold) {
    const reqCount = netWorth >= fg.richPlayerNetWorthGate ? 2 : 1;
    hasPersonnel = pickUnits(
      reqCount,
      ['soldiers', 'sicarios', 'militia', 'specops'],
      ['mules', 'couriers', 'lieutenants', 'capos']
    );
    summaryAr = `تضحية بـ ${reqCount} فرد + تسوية $${formatUsd(cost)} (-${loyaltyHit} ولاء).`;
    summaryEn = `Sacrifice ${reqCount} member(s) + $${formatUsd(cost)} settlement (-${loyaltyHit} loyalty).`;
    lockAr = `تحتاج ${reqCount} من أفراد العصابة على الأقل.`;
    lockEn = `Requires at least ${reqCount} gang member(s).`;
  } else if (!isFBI) {
    const reqCount = 2;
    hasPersonnel = pickUnits(
      reqCount,
      ['sicarios', 'militia', 'specops'],
      ['couriers', 'lieutenants', 'capos']
    );
    summaryAr = `تضحية بـ ${reqCount} عناصر متوسطة/عليا (رتبة 2+) + تسوية $${formatUsd(cost)} (-${loyaltyHit} ولاء).`;
    summaryEn = `Sacrifice ${reqCount} Rank 2+ operatives + $${formatUsd(cost)} settlement (-${loyaltyHit} loyalty).`;
    lockAr = `القضية ثقيلة: الشرطة ترفض صغار الشارع وتحتاج ${reqCount} عناصر رتبة 2+ (سعاة/قتلة أو أعلى).`;
    lockEn = `Heavy case: Police refuse street mules — requires ${reqCount} Rank 2+ operatives.`;
  } else {
    const seniorNeed = severity >= fg.fbiHighSevThreshold ? 2 : 1;
    const altNeed = severity >= fg.fbiHighSevThreshold ? 6 : 4;
    const seniorCount =
      norm.runnerUnits.lieutenants +
      norm.runnerUnits.capos +
      norm.combatUnits.militia +
      norm.combatUnits.specops;

    if (seniorCount >= seniorNeed) {
      hasPersonnel = pickUnits(seniorNeed, ['militia', 'specops'], ['lieutenants', 'capos']);
      summaryAr = `تسليم ${seniorNeed} قيادي كبير (رتبة 3+: ملازم/ميليشيا/كابو) + تسوية $${formatUsd(cost)} (-${loyaltyHit} ولاء).`;
      summaryEn = `Hand over ${seniorNeed} Senior Officer(s) (Rank 3+) + $${formatUsd(cost)} settlement (-${loyaltyHit} loyalty).`;
    } else {
      hasPersonnel = pickUnits(
        altNeed,
        ['sicarios', 'militia', 'specops'],
        ['couriers', 'lieutenants', 'capos']
      );
      summaryAr = `تسليم خلية كاملة (${altNeed} عناصر رتبة 2+) + تسوية $${formatUsd(cost)} (-${loyaltyHit} ولاء).`;
      summaryEn = `Hand over a full cell (${altNeed} Rank 2+ operatives) + $${formatUsd(cost)} settlement (-${loyaltyHit} loyalty).`;
      lockAr = `الـ FBI يرفض صغار الشارع! يحتاج ${seniorNeed} قيادي (رتبة 3+) أو ${altNeed} عناصر (رتبة 2+).`;
      lockEn = `FBI refuses low-level mules! Demands ${seniorNeed} Senior Officer(s) (Rank 3+) or ${altNeed} Rank 2+ operatives.`;
    }
  }

  if (hasPersonnel && totalFunds < cost) {
    lockAr = `رصيدك غير كافٍ لدفع تسوية الإغلاق ($${formatUsd(cost)}).`;
    lockEn = `Insufficient funds for settlement ($${formatUsd(cost)}).`;
  }

  return {
    eligible: hasPersonnel && totalFunds >= cost,
    cost,
    loyaltyHit,
    summaryAr,
    summaryEn,
    reasonIfLockedAr: lockAr,
    reasonIfLockedEn: lockEn,
    sacrificeCombat,
    sacrificeRunners,
  };
}

export function createRaidEncounter(
  state: GameState,
  agency: 'police' | 'fbi',
  reasonAr: string,
  reasonEn: string,
  actorId: string = 'player'
): RaidEncounter {
  const rd = COMBAT_CONSTANTS.raid;
  const fg = COMBAT_CONSTANTS.fallGuy;
  const isFBI = agency === 'fbi';
  const diff = getDifficultyConfig(state.difficulty);
  const netWorth = getNetWorth(state, actorId);
  const safeHeat = safeNonNeg(state.heat);

  const severity = isFBI
    ? clamp(Math.round(safeHeat / rd.fbiSeverityDivisor), rd.fbiMinSeverity, rd.fbiMaxSeverity)
    : clamp(
        Math.round(safeHeat / rd.policeSeverityDivisor),
        rd.policeMinSeverity,
        rd.policeMaxSeverity
      );

  const wealthScale = isFBI
    ? Math.min(rd.fbiWealthScaleMax, Math.floor(Math.sqrt(safeNonNeg(netWorth) / 1000) * rd.fbiWealthScaleCoeff))
    : Math.min(
        rd.policeWealthScaleMax,
        Math.floor(Math.sqrt(safeNonNeg(netWorth) / 1000) * rd.policeWealthScaleCoeff)
      );

  const baseReq = isFBI
    ? rd.fbiBasePower + severity * rd.fbiPowerPerSeverity + wealthScale
    : rd.policeBasePower + severity * rd.policePowerPerSeverity + wealthScale;
  const requiredFirepower = Math.round(baseReq * diff.raidPowerMult);

  const deployment = computeCombatDeployment(state);
  const ratio = deployment.totalFirepower / Math.max(1, requiredFirepower);

  let firefightChance: number;
  if (deployment.totalFighters <= 0) {
    firefightChance = 0;
  } else if (ratio <= 0) {
    firefightChance = rd.minFirefightChance;
  } else if (ratio < 1.0) {
    firefightChance = Math.round(rd.underpoweredBaseChance + ratio * rd.underpoweredSlope);
  } else {
    firefightChance = Math.round(rd.overpoweredBaseChance + (ratio - 1) * rd.overpoweredSlope);
  }
  if (deployment.totalFighters > 0) {
    firefightChance = clamp(firefightChance, rd.minFirefightChance, rd.maxFirefightChance);
  }

  const lawyerDiscount = state.gang.hasLawyer ? COMBAT_CONSTANTS.lawyerDiscountMult : 1.0;
  const repFx = getReputationEffects(state, actorId);
  const fbiProfileMult = isFBI ? repFx.federalScrutinyMult : 1.0;
  const bribeCost = Math.round(
    (isFBI
      ? rd.fbiBribeBase +
        severity * rd.fbiBribePerSeverity +
        Math.min(rd.fbiBribeWealthCap, netWorth * rd.fbiBribeWealthRate)
      : rd.policeBribeBase +
        severity * rd.policeBribePerSeverity +
        Math.min(rd.policeBribeWealthCap, netWorth * rd.policeBribeWealthRate)) *
      lawyerDiscount *
      fbiProfileMult *
      diff.bribeCostMult
  );
  const rawBail = isFBI
    ? rd.fbiBailBase +
      severity * rd.fbiBailPerSeverity +
      Math.min(rd.fbiBailWealthCap, netWorth * rd.fbiBailWealthRate)
    : rd.policeBailBase +
      severity * rd.policeBailPerSeverity +
      Math.min(rd.policeBailWealthCap, netWorth * rd.policeBailWealthRate);
  const bailCost = Math.round(rawBail * lawyerDiscount * diff.bribeCostMult);
  const diffBribeBonus =
    diff.id === 'easy'
      ? rd.bribeDiffBonusEasy
      : diff.id === 'hard'
      ? rd.bribeDiffPenaltyHard
      : diff.id === 'legendary'
      ? rd.bribeDiffPenaltyLegendary
      : 0;
  const bribeChance = clamp(
    (isFBI ? rd.bribeBaseChanceFbi : rd.bribeBaseChancePolice) + diffBribeBonus,
    rd.bribeMinChance,
    rd.bribeMaxChance
  );

  const fallGuyCost = computeFallGuySettlementCost(
    isFBI,
    rawBail,
    netWorth,
    lawyerDiscount,
    fbiProfileMult
  );

  return {
    agency,
    severity,
    requiredFirepower,
    bribeCost,
    bribeChance,
    bailCost,
    escapeChance: getEscapeChance(state, isFBI),
    firefightChance,
    reasonAr,
    reasonEn,
    fallGuyCost,
    fallGuyCount: isFBI ? (severity >= fg.fbiHighSevThreshold ? 2 : 1) : severity >= fg.policeHighSevThreshold ? 2 : 1,
    fallGuyMinRank: isFBI ? 3 : severity >= fg.policeHighSevThreshold ? 2 : 1,
    fallGuyAltCount: isFBI ? (severity >= fg.fbiHighSevThreshold ? 6 : 4) : 2,
    fallGuyLoyaltyHit: isFBI
      ? severity >= fg.fbiHighSevThreshold
        ? fg.fbiHighLoyaltyHit
        : fg.fbiStdLoyaltyHit
      : severity >= fg.policeHighSevThreshold
      ? fg.policeHighLoyaltyHit
      : fg.policeStdLoyaltyHit,
  };
}

export function getInventoryValue(state: GameState): number {
  let total = 0;
  for (const [id, item] of Object.entries(state.inventory || {})) {
    const qty = safeNonNeg(item?.qty);
    if (qty <= 0) continue;
    const p = safeNonNeg(state.prices?.[id]?.price ?? COMMODITY_MAP[id]?.basePrice);
    total += qty * p;
  }
  return Math.round(total);
}

/** Pure attrition step #1: consumes ammo, degrades condition & breaks heavily degraded weapons. */
function applyWeaponWearAndAmmo(
  arsenalIn: Record<WeaponId, WeaponStock>,
  assignments: WeaponAssignment[],
  raid: RaidEncounter,
  mitigation: number,
  rngStart: number
): {
  nextArsenal: Record<WeaponId, WeaponStock>;
  nextPrng: number;
  ammoSpent: number;
  weaponsLost: number;
} {
  const att = COMBAT_CONSTANTS.attrition;
  let rng = rngStart;
  const nextArsenal = { ...arsenalIn };
  for (const w of WEAPON_CATALOG) {
    nextArsenal[w.id] = { ...arsenalIn[w.id] };
  }

  let ammoSpent = 0;
  let weaponsLost = 0;
  const baseWear = (raid.agency === 'fbi' ? att.baseWearFbi : att.baseWearPolice) + raid.severity;
  const effectiveWear = Math.max(
    att.minEffectiveWear,
    Math.round(baseWear * (1 - mitigation * att.mitigationWearFactor))
  );
  const weaponUsedByType: Partial<Record<WeaponId, number>> = {};

  for (const asgn of assignments) {
    const spent = asgn.count * asgn.ammoPerFight;
    const st = nextArsenal[asgn.weaponId];
    const actualSpent = Math.min(safeNonNeg(st.ammo), spent);
    st.ammo = Math.max(0, safeNonNeg(st.ammo) - actualSpent);
    ammoSpent += actualSpent;
    weaponUsedByType[asgn.weaponId] = (weaponUsedByType[asgn.weaponId] || 0) + asgn.count;
  }

  for (const [wIdStr, usedCount] of Object.entries(weaponUsedByType)) {
    const wId = wIdStr as WeaponId;
    const st = nextArsenal[wId];
    if (!st || !usedCount) continue;

    const ratioUsed = Math.min(1, usedCount / Math.max(1, st.qty));
    const wear = Math.max(
      att.minWeaponWear,
      Math.round(effectiveWear * (att.wearRatioBase + att.wearRatioSpan * ratioUsed))
    );
    st.condition = Math.max(0, safeNonNeg(st.condition) - wear);

    if (st.condition < att.breakConditionThreshold && st.qty > 0) {
      const rBreak = nextRand(rng);
      rng = rBreak.nextState;
      const breakProb =
        st.condition < att.criticalConditionThreshold ? att.criticalBreakChance : att.wornBreakChance;
      if (rBreak.value < breakProb) {
        const broken = Math.min(st.qty, Math.max(1, Math.ceil(usedCount * att.brokenWeaponShare)));
        st.qty -= broken;
        weaponsLost += broken;
      }
    }
  }

  return { nextArsenal, nextPrng: rng, ammoSpent, weaponsLost };
}

/** Pure attrition step #2: applies frontline casualties (excluding remote garrisons) & weapon drops. */
function applyCombatCasualties(
  state: GameState,
  nextCombatIn: Record<CombatRankId, number>,
  nextArsenal: Record<WeaponId, WeaponStock>,
  deployment: CombatDeployment,
  raid: RaidEncounter,
  won: boolean,
  mitigation: number,
  rngStart: number
): {
  nextCombat: Record<CombatRankId, number>;
  nextPrng: number;
  casualties: number;
  weaponsDropped: number;
} {
  const att = COMBAT_CONSTANTS.attrition;
  let rng = rngStart;
  const nextCombat = { ...nextCombatIn };
  let casualties = 0;
  let weaponsDropped = 0;

  if (deployment.totalFighters <= 0) {
    return { nextCombat, nextPrng: rng, casualties: 0, weaponsDropped: 0 };
  }

  const ratio = deployment.totalFirepower / Math.max(1, raid.requiredFirepower);
  let baseLoss: number;
  if (won) {
    if (
      (ratio >= 2.0 && mitigation >= 0.3) ||
      (ratio >= 1.8 && (raid.agency === 'police' || mitigation >= 0.15))
    ) {
      baseLoss = 0;
    } else {
      baseLoss = Math.max(
        0,
        Math.round(
          ((raid.severity * (raid.agency === 'fbi' ? 0.28 : 0.16)) / Math.max(0.75, ratio)) *
            (1 - mitigation)
        )
      );
      if (ratio >= 1.4) baseLoss = Math.min(1, baseLoss);
    }
  } else {
    baseLoss = Math.max(
      1,
      Math.round((1 + raid.severity * (raid.agency === 'fbi' ? 0.48 : 0.32)) * (1 - mitigation * 0.5))
    );
  }

  let deathsLeft = Math.min(deployment.totalFighters, baseLoss);
  const { localCombat: localAvailCombat } = computeLocalCombatUnits(state);

  for (const rankId of CASUALTY_RANK_ORDER) {
    if (deathsLeft <= 0) break;
    const avail = localAvailCombat[rankId];
    if (avail <= 0) continue;

    const rankCfg = COMBAT_RANK_MAP[rankId];
    const rSurv = nextRand(rng);
    rng = rSurv.nextState;
    let take = Math.min(avail, deathsLeft);
    if (won && rankCfg.survivability >= att.eliteSurviveMin && take === 1 && rSurv.value < att.eliteSurviveChance) {
      take = 0;
    }

    if (take > 0) {
      nextCombat[rankId] = Math.max(0, safeNonNegInt(nextCombat[rankId]) - take);
      casualties += take;
      deathsLeft -= take;

      const rankWeapons = deployment.assignments.filter((a) => a.rankId === rankId);
      let droppedForRank = 0;
      for (let i = 0; i < take; i++) {
        const rDrop = nextRand(rng);
        rng = rDrop.nextState;
        if (rDrop.value < (won ? att.dropChanceWin : att.dropChanceLoss)) {
          const targetAsgn = rankWeapons[droppedForRank % Math.max(1, rankWeapons.length)];
          if (targetAsgn && nextArsenal[targetAsgn.weaponId].qty > 0) {
            nextArsenal[targetAsgn.weaponId].qty -= 1;
            weaponsDropped += 1;
            droppedForRank += 1;
          }
        }
      }
    }
  }

  return { nextCombat, nextPrng: rng, casualties, weaponsDropped };
}

export function applyFirefightAttrition(
  state: GameState,
  raid: RaidEncounter,
  won: boolean,
  rngStart: number
): {
  nextGang: GameState['gang'];
  nextPrng: number;
  casualties: number;
  weaponsLost: number;
  ammoSpent: number;
} {
  const att = COMBAT_CONSTANTS.attrition;
  const norm = normalizeGangState(state.gang);
  const deployment = computeCombatDeployment(state);
  const mitigation = ENFORCER_TIERS[norm.enforcerTier - 1]?.casualtyMitigation ?? 0;

  const wearRes = applyWeaponWearAndAmmo(
    norm.arsenal,
    deployment.assignments,
    raid,
    mitigation,
    rngStart
  );
  const casRes = applyCombatCasualties(
    state,
    norm.combatUnits,
    wearRes.nextArsenal,
    deployment,
    raid,
    won,
    mitigation,
    wearRes.nextPrng
  );

  const loyaltyLoss = won
    ? Math.min(att.winLoyaltyLossCap, att.winLoyaltyLossBase + casRes.casualties * att.loyaltyPerCasualty)
    : Math.min(att.lossLoyaltyLossCap, att.lossLoyaltyLossBase + casRes.casualties * att.loyaltyPerCasualty);

  const syncedGang = normalizeGangState({
    ...norm,
    combatUnits: casRes.nextCombat,
    arsenal: wearRes.nextArsenal,
    loyalty: Math.max(COMBAT_CONSTANTS.minLoyaltyFloor, norm.loyalty - loyaltyLoss),
  });

  return {
    nextGang: syncedGang,
    nextPrng: casRes.nextPrng,
    casualties: casRes.casualties,
    weaponsLost: wearRes.weaponsLost + casRes.weaponsDropped,
    ammoSpent: wearRes.ammoSpent,
  };
}

export function clearLayingLowState(state: GameState): GameState['heatOps'] {
  const normOps = normalizeHeatOpsState(state.heatOps);
  if (normOps.layingLowDaysLeft <= 0) return state.heatOps;
  return { ...normOps, layingLowDaysLeft: 0 };
}

export function applyRelocationAndTime(
  state: GameState,
  rng: number,
  targetCityId: string,
  daysElapsed: number,
  isConviction: boolean = false,
  actorId: string = 'player'
): Pick<
  GameState,
  | 'day'
  | 'cityId'
  | 'saturation'
  | 'routeHeat'
  | 'mapEvents'
  | 'wholesaleListings'
  | 'prices'
  | 'prngState'
  | 'launderedToday'
  | 'bankDepositedToday'
  | 'bankWithdrawnToday'
  | 'offshoreWithdrawnToday'
  | 'streetBoughtToday'
  | 'hustledToday'
  | 'gameOver'
  | 'victory'
  | 'endReasonAr'
  | 'endReasonEn'
> {
  const safeElapsed = safeNonNegInt(daysElapsed);
  const rawNextDay = state.day + safeElapsed;
  const reachedMax = state.maxDays !== null && rawNextDay >= state.maxDays;
  const nextDay = reachedMax && state.maxDays !== null ? state.maxDays : rawNextDay;

  const nextSat =
    safeElapsed > 0 ? decayAllSaturation(state.saturation, safeElapsed) : state.saturation;
  const driverBonus = state.gang?.hasDriver ? 1 : 0;
  const nextRouteHeat =
    safeElapsed > 0 ? decayRouteHeat(state.routeHeat, safeElapsed, driverBonus) : state.routeHeat;
  const nextMapEvents =
    safeElapsed > 0
      ? (state.mapEvents || []).filter((ev) => ev.expiresDay > nextDay)
      : state.mapEvents || [];
  const nextListings =
    safeElapsed > 0
      ? (state.wholesaleListings || [])
          .filter((l) => l.qty > 0 && (l.isHuman || l.expiresDay > nextDay))
          .map((l) => (l.isHuman && l.expiresDay < nextDay ? { ...l, expiresDay: nextDay } : l))
      : state.wholesaleListings || [];

  const pRes = generateCityPrices(
    targetCityId,
    nextSat,
    null,
    rng,
    state.difficulty || 'medium',
    false,
    state.thirst,
    nextMapEvents,
    state.gang,
    state.reputation?.rank ?? 1,
    buildWorldMarketContext({ ...state, day: nextDay }, targetCityId)
  );

  let endVictory = state.victory;
  let endReasonAr = state.endReasonAr;
  let endReasonEn = state.endReasonEn;
  if (reachedMax) {
    if (isConviction) {
      endVictory = false;
      endReasonAr = `انتهت مدة الجولة (${state.maxDays} يوم) أثناء قضائك عقوبة السجن أو الاحتجاز القانوني.`;
      endReasonEn = `The ${state.maxDays}-day run expired while you were serving a prison or custody sentence.`;
    } else if (state.victoryGoal && state.victoryGoal !== 'open' && state.gameMode !== 'domination') {
      const evalGoal = evaluateVictoryGoalStatus({ ...state, day: nextDay, cityId: targetCityId }, actorId);
      endVictory = evalGoal.won;
      endReasonAr = evalGoal.won
        ? evalGoal.reasonAr
        : `انتهت مدة الجولة (${state.maxDays} يوم) قبل إتمام هدف الفوز المختار (${evalGoal.labelAr}).`;
      endReasonEn = evalGoal.won
        ? evalGoal.reasonEn
        : `Time expired (${state.maxDays}d) before completing your chosen Victory Goal (${evalGoal.labelEn}).`;
    } else {
      endVictory = true;
      endReasonAr = `أنهيت مدة الجولة (${state.maxDays} يوم) بنجاح!`;
      endReasonEn = `You completed the ${state.maxDays}-day run!`;
    }
  }

  return {
    day: nextDay,
    cityId: targetCityId,
    saturation: nextSat,
    routeHeat: nextRouteHeat,
    mapEvents: nextMapEvents,
    wholesaleListings: nextListings,
    prices: pRes.prices,
    prngState: pRes.nextPrng,
    launderedToday: safeElapsed > 0 ? 0 : state.launderedToday,
    bankDepositedToday: safeElapsed > 0 ? 0 : state.bankDepositedToday ?? 0,
    bankWithdrawnToday: safeElapsed > 0 ? 0 : state.bankWithdrawnToday ?? 0,
    offshoreWithdrawnToday: safeElapsed > 0 ? 0 : state.offshoreWithdrawnToday ?? 0,
    streetBoughtToday: safeElapsed > 0 ? {} : state.streetBoughtToday ?? {},
    hustledToday: safeElapsed > 0 ? false : state.hustledToday,
    gameOver: reachedMax ? true : state.gameOver,
    victory: endVictory,
    endReasonAr,
    endReasonEn,
  };
}

/** Transitions an arrest into Police Custody or FBI Federal Trial (replaces instant Game Over). */
export function initiateLegalCase(
  state: GameState,
  rng: number,
  agency: 'police' | 'fbi',
  reasonAr: string,
  reasonEn: string
): {
  nextState: GameState;
  logType: 'danger';
  ar: string;
  en: string;
} {
  const tr = COMBAT_CONSTANTS.trial;
  const isFBI = agency === 'fbi';
  const safeDirty = safeNonNeg(state.dirtyCash);
  const safeHeat = safeNonNeg(state.heat);
  const safeSusp = safeNonNeg(state.suspicion);
  const seizedCargoValue = getInventoryValue(state);
  const seizedDirtyCash = isFBI ? safeDirty : Math.round(safeDirty * tr.policeSeizeDirtyRatio);
  const lawyerDisc = state.gang.hasLawyer ? COMBAT_CONSTANTS.lawyerDiscountMult : 1.0;

  let caseStrength: number = isFBI ? tr.baseCaseFbi : tr.baseCasePolice;
  caseStrength += Math.round(safeHeat * tr.caseHeatWeight);
  caseStrength += Math.round(safeSusp * tr.caseSuspWeight);
  if (seizedCargoValue > 0) {
    caseStrength += Math.min(tr.caseCargoMaxBonus, Math.round(Math.log10(seizedCargoValue + 10) * 5));
  }
  caseStrength -= safeNonNegInt(state.frontLevel) * tr.caseFrontShieldPerLv;
  if (state.gang.hasLawyer) caseStrength -= tr.caseLawyerBonus;
  // LAW-01 + Mole Network 2.0: Compromised FBI/Interpol/LocalPD moles sabotage prosecution evidence in trials
  const fbiMoleSupp = isFBI ? getAgencySuppression(state, 'fbi') : 0;
  const interpolMoleSupp = isFBI ? getAgencySuppression(state, 'interpol') : 0;
  const localPdMoleSupp = !isFBI ? getAgencySuppression(state, 'local_pd') : 0;
  const trialMoleSupp = isFBI ? Math.max(fbiMoleSupp, interpolMoleSupp) : localPdMoleSupp;
  const trialSavingAgency =
    trialMoleSupp > 0
      ? isFBI
        ? fbiMoleSupp >= interpolMoleSupp
          ? ('fbi' as const)
          : ('interpol' as const)
        : ('local_pd' as const)
      : null;
  const trialMoleCut = trialMoleSupp > 0 ? Math.round(trialMoleSupp * 28) : 0;
  if (trialMoleCut > 0) {
    caseStrength -= trialMoleCut;
  }
  caseStrength = clamp(caseStrength, tr.caseMinStrength, tr.caseMaxStrength);

  const liquidAndChecking =
    Math.max(0, safeDirty - seizedDirtyCash) +
    safeNonNeg(state.cleanCash) +
    safeNonNeg(state.bank?.checking);

  const bailCost = Math.round(
    clamp(
      tr.bailBase + seizedCargoValue * tr.bailCargoRate + safeHeat * tr.bailHeatRate,
      tr.bailMin,
      tr.bailMax
    ) * lawyerDisc
  );
  const pleaFine = Math.round(
    Math.max(tr.pleaMin, liquidAndChecking * tr.pleaLiquidRate + seizedCargoValue * tr.pleaCargoRate) *
      lawyerDisc
  );
  const defenseLegalFee = Math.round((isFBI ? tr.defenseFeeFbi : tr.defenseFeePolice) * lawyerDisc);

  const acquittalChance = clamp(
    Math.round(
      tr.acquittalBase +
        (state.gang.hasLawyer ? tr.acquittalLawyerBonus : 0) +
        (seizedCargoValue === 0 ? tr.acquittalNoCargoBonus : tr.acquittalCargoPenalty) -
        safeSusp * tr.acquittalSuspWeight -
        safeHeat * tr.acquittalHeatWeight
    ),
    tr.acquittalMin,
    tr.acquittalMax
  );
  const defenseWinChance = clamp(
    Math.round(100 - caseStrength + (state.gang.hasLawyer ? tr.defenseLawyerBonus : 0)),
    tr.defenseMin,
    tr.defenseMax
  );

  const legalCase: LegalCase = {
    agency,
    caseStrength,
    bailCost,
    pleaFine,
    defenseLegalFee,
    acquittalChance,
    defenseWinChance,
    seizedCargoValue,
    seizedDirtyCash,
    reasonAr,
    reasonEn,
  };

  const identifiedOnArrest = addWantedPoints(
    {
      ...state,
      prngState: rng,
      dirtyCash: Math.max(0, safeDirty - seizedDirtyCash),
      inventory: {},
      heatOps: clearLayingLowState(state),
      activeRaid: null,
      activeTrial: legalCase,
    },
    isFBI ? tr.arrestWpFbi : tr.arrestWpPolice,
    {
      identifyOnAdd: true,
      countArrest: true,
      frontCoverApplies: true,
      agency: isFBI ? 'fbi' : 'local_pd',
    }
  );

  const arrestedState = recordLedger(identifiedOnArrest, {
    category: 'gang',
    kind: 'arrest_seizure',
    cityId: state.cityId,
    cashDelta: seizedDirtyCash > 0 ? -seizedDirtyCash : undefined,
    titleAr: isFBI ? 'القبض عليك وإحالتك لمحكمة الـ FBI' : 'القبض عليك واحتجازك في قسم الشرطة',
    titleEn: isFBI ? 'Arrested & Indicted for FBI Federal Trial' : 'Arrested & Held in Police Custody',
    detailAr: `${reasonAr} • المصادرة: كاش قذر $${formatUsd(seizedDirtyCash)} وبضاعة $${formatUsd(seizedCargoValue)} • قوة الملف: ${caseStrength}%`,
    detailEn: `${reasonEn} • Seized: $${formatUsd(seizedDirtyCash)} dirty cash & $${formatUsd(seizedCargoValue)} cargo • Case: ${caseStrength}%`,
    severity: 'danger',
    factors: [
      { code: 'case_strength', val: caseStrength, unit: '%', tone: 'neg' },
      ...(seizedDirtyCash > 0 ? [{ code: 'dirty_cash_lost', val: -seizedDirtyCash, unit: '$' as const, tone: 'neg' as const }] : []),
      ...(seizedCargoValue > 0 ? [{ code: 'cargo_seized_val', val: -seizedCargoValue, unit: '$' as const, tone: 'neg' as const }] : []),
    ],
  });

  const finalArrestedState =
    trialSavingAgency && trialMoleCut > 0
      ? recordMoleIntercept(
          arrestedState,
          trialSavingAgency,
          'trial',
          `خرّب أدلة الادعاء داخل المحكمة وأضعف قوة الملف بمقدار -${trialMoleCut}%!`,
          `Sabotaged prosecution evidence in court, weakening Case Strength by -${trialMoleCut}%!`
        )
      : arrestedState;

  return {
    nextState: finalArrestedState,
    logType: 'danger',
    ar: isFBI
      ? `تم القبض عليك من الـ FBI وإحالتك لمحاكمة فيدرالية! (صودرت البضاعة بقيمة $${formatUsd(seizedCargoValue)} و$${formatUsd(seizedDirtyCash)} كاش قذر).`
      : `تم احتجازك في قسم الشرطة! (صودرت البضاعة بقيمة $${formatUsd(seizedCargoValue)} و$${formatUsd(seizedDirtyCash)} كاش قذر). اختر مسارك القانوني.`,
    en: isFBI
      ? `Arrested by the FBI and indicted for Federal Trial! (Seized $${formatUsd(seizedCargoValue)} cargo & $${formatUsd(seizedDirtyCash)} dirty cash).`
      : `Detained at the Police Precinct! (Seized $${formatUsd(seizedCargoValue)} cargo & $${formatUsd(seizedDirtyCash)} dirty cash). Choose your legal move.`,
  };
}

export { clampGarrisonAllocations };
