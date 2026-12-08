import { CITY_MAP } from '../data/cities';
import { COMMODITY_MAP } from '../data/commodities';
import {
  FRONT_UPGRADES,
  getActiveRaidDeterrence,
  normalizeGangState,
} from '../data/upgrades';
import { recordLedger } from './ledger';
import { clampGarrisonAllocations, computeActiveLocalFirepower } from './localForce';
import { getCargoCapacity, getCargoUsed, getHeatEffects, getNetWorth } from './market';
import {
  clamp,
  formatUsd,
  getDifficultyConfig,
  isActionCrisisLocked,
  roundTo,
  safeNonNeg,
  safeNonNegInt,
} from './mathGuards';
import { penalizeReputation } from './reputation';
import {
  CombatRankId,
  GameState,
  HeatOpsState,
  PagerMessage,
  RunnerRankId,
} from './types';
import { shiftUnderworldRep } from './underworld';
import {
  WANTED_CONFIG,
  getAgencySuppression,
  getPlayerWantedStars,
  normalizeWantedState,
  reduceWantedPoints,
} from './wanted';

export const HEAT_OPS_CONFIG = {
  // 1. Go Dark (Safe House Lay-Low — Day-by-Day)
  goDarkDays: 3,
  goDarkImmediateCool: 14,
  goDarkDailyCool: 10,
  goDarkHotCargoCoolMult: 0.5,
  goDarkDailyUpkeep: 600,
  goDarkRaidMult: 0.35,        // -65% nightly raid probability while hiding (normal)
  goDarkManhuntRaidMult: 0.55, // Only -45% when hiding during active 80%+ FBI Manhunt
  goDarkHotCargoThreshold: 80, // Carrying >80w hot contraband in pocket halves daily Safe House cooling
  goDarkCooldownDays: 10,
  goDarkBurnoutWindowDays: 25, // Repeating Go Dark within 25d escalates cooldown: 10d -> 18d -> 26d
  goDarkBurnoutStepDays: 8,
  goDarkMaxCooldownDays: 26,

  // 2. Burn the Dossier (Federal Fixer — Clean Cash / Checking Only)
  dossierCool: 20,
  dossierMinFrontLevel: 1, // Front Lv.2+ (Car Wash or higher)
  dossierBaseCost: 12000,
  dossierWealthRate: 0.032,
  dossierMaxBaseCost: 280000,
  dossierSuspicionGain: 10,
  dossierCooldownDays: 6,
  dossierEscalationWindowDays: 15,
  dossierEscalationMult: 1.6,
  dossierMaxEscalationStacks: 3,
  dossierLawyerDiscountMult: 0.75,
  dossierCostRoundStep: 100,

  // 3. Preemptive Scapegoat (Rank 2+/3+ Operatives + Pocket Cargo)
  scapegoatCool: 32,
  scapegoatMinCargoValue: 2000,
  scapegoatCargoShare: 0.35,
  scapegoatFullSacrificeCutoff: 6000,
  scapegoatLoyaltyHit: 20,
  scapegoatLoyaltyFloor: 5,
  scapegoatRpPenalty: 35,
  scapegoatUnderworldPenalty: -145,
  scapegoatCooldownDays: 8,

  // 4. Situational Heat Floors & Nightly Cooling/Raid Telemetry
  crackdownHeatFloor: 12,
  hotCargoHeatFactorMin: 1.35,
  hotCargoMinPocketCapRef: 50,
  hotCargoCapacityRatio: 0.6,
  hotCargoHeatFloor: 10,
  atFloorEpsilon: 0.1,
  baseDailyCool: 2.0,
  lawyerCoolBonus: 1.5,
  godfatherCoolBonus: 1.2,
  fbiHeatThreshold: 76,
  fbiWantedStarMin: 3,
  manhuntHeatThreshold: 80,
  raidProbHeat85: 0.36,
  raidProbHeat70: 0.22,
  raidProbHeat55: 0.13,
  raidProbBase: 0.08,
  raidProbMax: 0.65,
  pagerLogCap: 80,
} as const;

export type NormalizedHeatOpsState = Required<Omit<HeatOpsState, 'goDarkImmediateDropped'>> &
  Pick<HeatOpsState, 'goDarkImmediateDropped'>;

export function createInitialHeatOps(): NormalizedHeatOpsState {
  return {
    layingLowDaysLeft: 0,
    goDarkCooldownUntil: 1,
    goDarkUseCount: 0,
    lastGoDarkDay: 0,
    dossierCooldownUntil: 1,
    dossierBurnCount: 0,
    lastDossierBurnDay: 0,
    scapegoatCooldownUntil: 1,
  };
}

export function normalizeHeatOpsState(h?: HeatOpsState | null): NormalizedHeatOpsState {
  if (!h || typeof h !== 'object') return createInitialHeatOps();
  const rawDropped = Number(h.goDarkImmediateDropped);
  return {
    layingLowDaysLeft: safeNonNegInt(h.layingLowDaysLeft),
    goDarkImmediateDropped:
      h.goDarkImmediateDropped !== undefined && Number.isFinite(rawDropped)
        ? clamp(roundTo(rawDropped, 1), 0, HEAT_OPS_CONFIG.goDarkImmediateCool)
        : undefined,
    goDarkCooldownUntil: Math.max(1, safeNonNegInt(h.goDarkCooldownUntil, 1)),
    goDarkUseCount: safeNonNegInt(h.goDarkUseCount),
    lastGoDarkDay: safeNonNegInt(h.lastGoDarkDay),
    dossierCooldownUntil: Math.max(1, safeNonNegInt(h.dossierCooldownUntil, 1)),
    dossierBurnCount: safeNonNegInt(h.dossierBurnCount),
    lastDossierBurnDay: safeNonNegInt(h.lastDossierBurnDay),
    scapegoatCooldownUntil: Math.max(1, safeNonNegInt(h.scapegoatCooldownUntil, 1)),
  };
}

export function getEffectiveGoDarkDailyCool(state: GameState): number {
  const cargoUsed = getCargoUsed(state.inventory);
  return cargoUsed > HEAT_OPS_CONFIG.goDarkHotCargoThreshold
    ? HEAT_OPS_CONFIG.goDarkDailyCool * HEAT_OPS_CONFIG.goDarkHotCargoCoolMult
    : HEAT_OPS_CONFIG.goDarkDailyCool;
}

export function isLayingLow(state: GameState): boolean {
  return safeNonNegInt(state.heatOps?.layingLowDaysLeft) > 0;
}

/**
 * Heat 3.0 — Zero Permanent Floors:
 * Only temporary, situational causes hold a floor until the cause ends:
 *  1) Post-Firefight Aftermath (18%-25% for 2-3 days)
 *  2) Active City DEA Crackdown event in current city (12%)
 *  3) Hot Pocket Contraband (>60% pocket capacity filled with high-heat drugs, 10%)
 */
export function getPlayerHeatFloor(
  state: GameState,
  _actorId: string = 'player'
): number {
  const w = normalizeWantedState(state.wanted);
  const aftermathFloor = w.aftermathDaysLeft > 0 ? w.aftermathFloor : 0;

  const hasCityCrackdown = (state.mapEvents || []).some(
    (ev) =>
      ev.kind === 'dea_crackdown' &&
      ev.cityId === state.cityId &&
      ev.expiresDay > state.day
  );
  const crackdownFloor = hasCityCrackdown ? HEAT_OPS_CONFIG.crackdownHeatFloor : 0;

  let hotCargoWeight = 0;
  for (const [cid, inv] of Object.entries(state.inventory || {})) {
    const qty = safeNonNeg(inv?.qty);
    if (qty <= 0) continue;
    const item = COMMODITY_MAP[cid];
    if (item && item.heatFactor >= HEAT_OPS_CONFIG.hotCargoHeatFactorMin) {
      hotCargoWeight += qty * item.weight;
    }
  }
  const pocketCap = Math.max(HEAT_OPS_CONFIG.hotCargoMinPocketCapRef, getCargoCapacity(state));
  const hotCargoFloor =
    hotCargoWeight > pocketCap * HEAT_OPS_CONFIG.hotCargoCapacityRatio
      ? HEAT_OPS_CONFIG.hotCargoHeatFloor
      : 0;

  return Math.max(aftermathFloor, crackdownFloor, hotCargoFloor);
}

function getPocketCargoLiveValue(state: GameState): number {
  let total = 0;
  for (const [cid, inv] of Object.entries(state.inventory || {})) {
    const qty = safeNonNeg(inv?.qty);
    if (qty <= 0) continue;
    const unit = safeNonNeg(
      state.prices?.[cid]?.price ?? COMMODITY_MAP[cid]?.basePrice ?? inv.avgCost
    );
    total += qty * unit;
  }
  return Math.round(total);
}

function pushHeatLog(
  state: GameState,
  type: PagerMessage['type'],
  textAr: string,
  textEn: string
): GameState {
  const nextSeq = state.logSeq + 1;
  return {
    ...state,
    logSeq: nextSeq,
    pagerLog: [
      { id: `log-${state.day}-${nextSeq}`, day: state.day, type, textAr, textEn },
      ...state.pagerLog,
    ].slice(0, HEAT_OPS_CONFIG.pagerLogCap),
  };
}

/** Pure telemetry helper: computes tonight's nightly raid probability % (100% synced with turnProcessor). */
function computeTonightRaidChancePct(
  state: GameState,
  ops: HeatOpsState,
  activeLocalFp: number
): number {
  const diff = getDifficultyConfig(state.difficulty);
  const heat = safeNonNeg(state.heat);
  const isFbiThreat =
    heat >= HEAT_OPS_CONFIG.fbiHeatThreshold ||
    getPlayerWantedStars(state) >= HEAT_OPS_CONFIG.fbiWantedStarMin;
  const hasRaidImmunity =
    state.day < safeNonNeg(state.raidImmunityUntilDay) ||
    (!isFbiThreat && state.day < safeNonNeg(state.policeRaidImmunityUntilDay));

  if (heat < diff.raidHeatThreshold || hasRaidImmunity) return 0;

  const baseProb =
    heat >= 85
      ? HEAT_OPS_CONFIG.raidProbHeat85
      : heat >= 70
      ? HEAT_OPS_CONFIG.raidProbHeat70
      : heat >= 55
      ? HEAT_OPS_CONFIG.raidProbHeat55
      : HEAT_OPS_CONFIG.raidProbBase;
  const deterrenceMult = isFbiThreat ? 1 : 1 - getActiveRaidDeterrence(activeLocalFp);
  const moleSupp = getAgencySuppression(state, isFbiThreat ? 'fbi' : 'local_pd');
  const rawProb = Math.min(
    HEAT_OPS_CONFIG.raidProbMax,
    baseProb * diff.raidProbMult * deterrenceMult * (1 - moleSupp)
  );
  const hideMult =
    heat >= HEAT_OPS_CONFIG.manhuntHeatThreshold
      ? HEAT_OPS_CONFIG.goDarkManhuntRaidMult
      : HEAT_OPS_CONFIG.goDarkRaidMult;
  const effProb = ops.layingLowDaysLeft > 0 ? rawProb * hideMult : rawProb;
  return Math.round(effProb * 100);
}

/** Pure helper: evaluates Go Dark eligibility & bilingual lock message. */
function evaluateGoDarkEligibility(
  state: GameState,
  ops: HeatOpsState,
  hasSafeHouse: boolean,
  isBlocked: boolean,
  atFloor: boolean
): { eligible: boolean; cooldownLeft: number; lockAr: string; lockEn: string } {
  const cooldownLeft = Math.max(0, ops.goDarkCooldownUntil - state.day);
  let lockAr = '';
  let lockEn = '';

  if (isBlocked) {
    lockAr = 'غير متاح أثناء الأزمات أو الانتخابات.';
    lockEn = 'Unavailable during active crises or elections.';
  } else if (ops.layingLowDaysLeft > 0) {
    lockAr = `أنت مختبئ في الوكر بالفعل (${ops.layingLowDaysLeft} يوم متبقي).`;
    lockEn = `Already laying low (${ops.layingLowDaysLeft}d remaining).`;
  } else if (!hasSafeHouse) {
    lockAr = 'يتطلب شراء «المخبأ السري (Safe House)» من تبويب العصابة أولاً ($40,000).';
    lockEn = 'Requires owning a Safe House ($40,000 in Gang → Specialists).';
  } else if (cooldownLeft > 0) {
    lockAr = `فترة انتظار: متاح بعد ${cooldownLeft} يوم.`;
    lockEn = `Cooldown active: available in ${cooldownLeft}d.`;
  } else if (atFloor) {
    lockAr = 'حرارتك عند الحد الأدنى بالفعل.';
    lockEn = 'Your Heat is already at its minimum floor.';
  }

  return { eligible: !lockEn, cooldownLeft, lockAr, lockEn };
}

/** Pure helper: evaluates Burn Dossier cost, escalation level & eligibility. */
function evaluateDossierStatus(
  state: GameState,
  ops: HeatOpsState,
  hasLawyer: boolean,
  netWorth: number,
  isBlocked: boolean,
  atFloor: boolean
): {
  eligible: boolean;
  cost: number;
  cooldownLeft: number;
  cleanAvailable: number;
  escalationLevel: number;
  lockAr: string;
  lockEn: string;
} {
  const heatFx = getHeatEffects(state.heat);
  const cooldownLeft = Math.max(0, ops.dossierCooldownUntil - state.day);
  const recentBurnActive =
    ops.lastDossierBurnDay > 0 &&
    state.day - ops.lastDossierBurnDay <= HEAT_OPS_CONFIG.dossierEscalationWindowDays;
  const escalationLevel = recentBurnActive ? ops.dossierBurnCount : 0;
  const escMult = Math.pow(
    HEAT_OPS_CONFIG.dossierEscalationMult,
    Math.min(HEAT_OPS_CONFIG.dossierMaxEscalationStacks, escalationLevel)
  );
  const baseDossier = Math.min(
    HEAT_OPS_CONFIG.dossierMaxBaseCost,
    Math.max(
      HEAT_OPS_CONFIG.dossierBaseCost,
      HEAT_OPS_CONFIG.dossierBaseCost + Math.max(0, netWorth) * HEAT_OPS_CONFIG.dossierWealthRate
    )
  );
  const lawyerMult = hasLawyer ? HEAT_OPS_CONFIG.dossierLawyerDiscountMult : 1.0;
  const step = HEAT_OPS_CONFIG.dossierCostRoundStep;
  const cost = Math.round((baseDossier * heatFx.bribeMult * escMult * lawyerMult) / step) * step;
  const cleanAvailable = safeNonNeg(state.cleanCash) + safeNonNeg(state.bank?.checking);

  let lockAr = '';
  let lockEn = '';
  if (isBlocked) {
    lockAr = 'غير متاح أثناء الأزمات أو الانتخابات.';
    lockEn = 'Unavailable during active crises or elections.';
  } else if (!hasLawyer || safeNonNegInt(state.frontLevel) < HEAT_OPS_CONFIG.dossierMinFrontLevel) {
    lockAr = 'يتطلب «المحامي الفاسد» + واجهة شرعية Lv.2 على الأقل.';
    lockEn = 'Requires Corrupt Lawyer + Legal Front Lv.2 or higher.';
  } else if (cooldownLeft > 0) {
    lockAr = `فترة انتظار: متاح بعد ${cooldownLeft} يوم.`;
    lockEn = `Cooldown active: available in ${cooldownLeft}d.`;
  } else if (atFloor) {
    lockAr = 'حرارتك عند الحد الأدنى بالفعل.';
    lockEn = 'Your Heat is already at its minimum floor.';
  } else if (cleanAvailable < cost) {
    lockAr = `يُدفع من الكاش النظيف/الجاري فقط (المتوفر $${formatUsd(cleanAvailable)} من $${formatUsd(cost)}).`;
    lockEn = `Must be paid in Clean Cash / Checking ($${formatUsd(cleanAvailable)} / $${formatUsd(cost)}).`;
  }

  return { eligible: !lockEn, cost, cooldownLeft, cleanAvailable, escalationLevel, lockAr, lockEn };
}

/** Pure helper: evaluates Preemptive Scapegoat operatives, evidence value & lock reason. */
function evaluateScapegoatStatus(
  state: GameState,
  ops: HeatOpsState,
  normGang: ReturnType<typeof normalizeGangState>,
  isBlocked: boolean,
  atFloor: boolean
): {
  eligible: boolean;
  cooldownLeft: number;
  pocketVal: number;
  summaryAr: string;
  summaryEn: string;
  lockAr: string;
  lockEn: string;
  useSenior: boolean;
} {
  const cooldownLeft = Math.max(0, ops.scapegoatCooldownUntil - state.day);
  const seniorCount =
    normGang.runnerUnits.lieutenants +
    normGang.runnerUnits.capos +
    normGang.combatUnits.militia +
    normGang.combatUnits.specops;
  const midPlusCount =
    seniorCount + normGang.runnerUnits.couriers + normGang.combatUnits.sicarios;
  const useSenior = seniorCount >= 1;
  const hasOperatives = useSenior || midPlusCount >= 2;
  const pocketVal = getPocketCargoLiveValue(state);
  const hasCargo = pocketVal >= HEAT_OPS_CONFIG.scapegoatMinCargoValue;

  const cargoTagAr =
    pocketVal < HEAT_OPS_CONFIG.scapegoatFullSacrificeCutoff
      ? 'كامل بضاعة الجيب'
      : '35% من بضاعة الجيب';
  const cargoTagEn =
    pocketVal < HEAT_OPS_CONFIG.scapegoatFullSacrificeCutoff
      ? 'all pocket cargo'
      : '35% of pocket cargo';

  const summaryAr = useSenior
    ? `تسليم 1 قائد (رتبة 3+) + ${cargoTagAr} • -${HEAT_OPS_CONFIG.scapegoatLoyaltyHit} ولاء • -${HEAT_OPS_CONFIG.scapegoatRpPenalty} RP`
    : `تسليم 2 عناصر (رتبة 2+) + ${cargoTagAr} • -${HEAT_OPS_CONFIG.scapegoatLoyaltyHit} ولاء • -${HEAT_OPS_CONFIG.scapegoatRpPenalty} RP`;
  const summaryEn = useSenior
    ? `Sacrifice 1 Senior Officer (R3+) + ${cargoTagEn} • -${HEAT_OPS_CONFIG.scapegoatLoyaltyHit} Loyalty • -${HEAT_OPS_CONFIG.scapegoatRpPenalty} RP`
    : `Sacrifice 2 Mid Operatives (R2+) + ${cargoTagEn} • -${HEAT_OPS_CONFIG.scapegoatLoyaltyHit} Loyalty • -${HEAT_OPS_CONFIG.scapegoatRpPenalty} RP`;

  let lockAr = '';
  let lockEn = '';
  if (isBlocked) {
    lockAr = 'غير متاح أثناء الأزمات أو الانتخابات.';
    lockEn = 'Unavailable during active crises or elections.';
  } else if (cooldownLeft > 0) {
    lockAr = `فترة انتظار: متاح بعد ${cooldownLeft} يوم.`;
    lockEn = `Cooldown active: available in ${cooldownLeft}d.`;
  } else if (atFloor) {
    lockAr = 'حرارتك عند الحد الأدنى بالفعل.';
    lockEn = 'Your Heat is already at its minimum floor.';
  } else if (!hasOperatives) {
    lockAr =
      'يتطلب 1 قيادي (رتبة 3+) أو 2 عناصر (رتبة 2+: سعاة/قتلة) — الشرطة ترفض الرتبة الأولى!';
    lockEn =
      'Requires 1 Senior Officer (R3+) or 2 Rank 2+ operatives (Couriers/Sicarios) — Rank 1 rejected!';
  } else if (!hasCargo) {
    lockAr = `يتطلب بضاعة في جيبك بقيمة لا تقل عن $${formatUsd(HEAT_OPS_CONFIG.scapegoatMinCargoValue)} لتسليمها كدليل.`;
    lockEn = `Requires at least $${formatUsd(HEAT_OPS_CONFIG.scapegoatMinCargoValue)} of pocket cargo to hand over as evidence.`;
  }

  return { eligible: !lockEn, cooldownLeft, pocketVal, summaryAr, summaryEn, lockAr, lockEn, useSenior };
}

export interface HeatOpsStatus {
  heatFloor: number;
  dailyCoolRate: number;
  tonightRaidChancePct: number;
  layingLowDaysLeft: number;
  goDarkEligible: boolean;
  goDarkCooldownLeft: number;
  goDarkLockAr: string;
  goDarkLockEn: string;
  dossierEligible: boolean;
  dossierCost: number;
  dossierCooldownLeft: number;
  dossierCleanAvailable: number;
  dossierEscalationLevel: number;
  dossierLockAr: string;
  dossierLockEn: string;
  scapegoatEligible: boolean;
  scapegoatCooldownLeft: number;
  scapegoatPocketVal: number;
  scapegoatSummaryAr: string;
  scapegoatSummaryEn: string;
  scapegoatLockAr: string;
  scapegoatLockEn: string;
  scapegoatUseSenior: boolean;
}

export function getHeatOpsStatus(
  state: GameState,
  actorId: string = 'player'
): HeatOpsStatus {
  const ops = normalizeHeatOpsState(state.heatOps);
  const normGang = normalizeGangState(state.gang);
  const diff = getDifficultyConfig(state.difficulty);
  const frontIdx = clamp(safeNonNegInt(state.frontLevel), 0, FRONT_UPGRADES.length - 1);
  const front = FRONT_UPGRADES[frontIdx];
  const netWorth = getNetWorth(state, actorId);
  const heatFloor = getPlayerHeatFloor(state, actorId);
  const isBlocked = isActionCrisisLocked(state);
  const atFloor = safeNonNeg(state.heat) <= heatFloor + HEAT_OPS_CONFIG.atFloorEpsilon;

  const lawyerCool = normGang.hasLawyer ? HEAT_OPS_CONFIG.lawyerCoolBonus : 0;
  const godfatherCool = state.council?.godfatherId === actorId ? HEAT_OPS_CONFIG.godfatherCoolBonus : 0;
  const layLowCool = ops.layingLowDaysLeft > 0 ? getEffectiveGoDarkDailyCool(state) : 0;
  const cityCoolBonus = CITY_MAP[state.cityId]?.traits?.heatDecayBonus ?? 0;
  const bonusCool = front.heatDecayBonus + lawyerCool + godfatherCool + layLowCool + cityCoolBonus;
  const dailyCoolRate = roundTo(HEAT_OPS_CONFIG.baseDailyCool + bonusCool * diff.heatCoolMult, 1);

  const activeLocalFp = computeActiveLocalFirepower(state);
  const tonightRaidChancePct = computeTonightRaidChancePct(state, ops, activeLocalFp);

  const goDark = evaluateGoDarkEligibility(state, ops, normGang.hasSafeHouse, isBlocked, atFloor);
  const dossier = evaluateDossierStatus(state, ops, normGang.hasLawyer, netWorth, isBlocked, atFloor);
  const scapegoat = evaluateScapegoatStatus(state, ops, normGang, isBlocked, atFloor);

  return {
    heatFloor,
    dailyCoolRate,
    tonightRaidChancePct,
    layingLowDaysLeft: ops.layingLowDaysLeft,
    goDarkEligible: goDark.eligible,
    goDarkCooldownLeft: goDark.cooldownLeft,
    goDarkLockAr: goDark.lockAr,
    goDarkLockEn: goDark.lockEn,
    dossierEligible: dossier.eligible,
    dossierCost: dossier.cost,
    dossierCooldownLeft: dossier.cooldownLeft,
    dossierCleanAvailable: dossier.cleanAvailable,
    dossierEscalationLevel: dossier.escalationLevel,
    dossierLockAr: dossier.lockAr,
    dossierLockEn: dossier.lockEn,
    scapegoatEligible: scapegoat.eligible,
    scapegoatCooldownLeft: scapegoat.cooldownLeft,
    scapegoatPocketVal: scapegoat.pocketVal,
    scapegoatSummaryAr: scapegoat.summaryAr,
    scapegoatSummaryEn: scapegoat.summaryEn,
    scapegoatLockAr: scapegoat.lockAr,
    scapegoatLockEn: scapegoat.lockEn,
    scapegoatUseSenior: scapegoat.useSenior,
  };
}

/** 1. Go Dark (Safe House Lay-Low — Day-by-Day) */
export function activateGoDark(
  state: GameState,
  actorId: string = 'player'
): GameState {
  const status = getHeatOpsStatus(state, actorId);
  if (!status.goDarkEligible) return state;

  const ops = normalizeHeatOpsState(state.heatOps);
  const recentGoDark =
    ops.lastGoDarkDay > 0 &&
    state.day - ops.lastGoDarkDay <= HEAT_OPS_CONFIG.goDarkBurnoutWindowDays;
  const burnoutLevel = recentGoDark ? ops.goDarkUseCount : 0;
  const effectiveCooldown = Math.min(
    HEAT_OPS_CONFIG.goDarkMaxCooldownDays,
    HEAT_OPS_CONFIG.goDarkCooldownDays + burnoutLevel * HEAT_OPS_CONFIG.goDarkBurnoutStepDays
  );

  const currentHeat = safeNonNeg(state.heat);
  const nextHeat = Math.max(
    status.heatFloor,
    roundTo(currentHeat - HEAT_OPS_CONFIG.goDarkImmediateCool, 1)
  );
  const dropped = Math.max(0, roundTo(currentHeat - nextHeat, 1));
  const effDailyCool = getEffectiveGoDarkDailyCool(state);
  const raidReductionPct =
    currentHeat >= HEAT_OPS_CONFIG.manhuntHeatThreshold
      ? Math.round((1 - HEAT_OPS_CONFIG.goDarkManhuntRaidMult) * 100)
      : Math.round((1 - HEAT_OPS_CONFIG.goDarkRaidMult) * 100);

  let next = pushHeatLog(
    {
      ...state,
      heat: nextHeat,
      heatOps: {
        ...ops,
        layingLowDaysLeft: HEAT_OPS_CONFIG.goDarkDays,
        goDarkImmediateDropped: dropped,
        goDarkCooldownUntil: state.day + effectiveCooldown,
        goDarkUseCount: burnoutLevel + 1,
        lastGoDarkDay: state.day,
      },
    },
    'success',
    `دخلت وضع الاختفاء في المخبأ السري (Go Dark لمدة ${HEAT_OPS_CONFIG.goDarkDays} أيام)! انخفضت الحرارة -${dropped}% فورًا وتنخفض -${effDailyCool}%/يوم إضافية (-${raidReductionPct}% خطر مداهمة).`,
    `Went Dark in your Safe House (${HEAT_OPS_CONFIG.goDarkDays}d)! Heat dropped -${dropped}% instantly + -${effDailyCool}%/day bonus cooling (-${raidReductionPct}% raid risk).`
  );

  next = recordLedger(next, {
    category: 'empire',
    kind: 'heat_go_dark',
    cityId: state.cityId,
    titleAr: `اختفاء في المخبأ السري (Go Dark • ${HEAT_OPS_CONFIG.goDarkDays} أيام)`,
    titleEn: `Went Dark in Safe House (${HEAT_OPS_CONFIG.goDarkDays}d Lay-Low)`,
    detailAr: `تبريد فوري -${dropped}% • -${effDailyCool}%/يوم إضافي • تجميد السوق والسفر والمصانع • $${HEAT_OPS_CONFIG.goDarkDailyUpkeep}/يوم`,
    detailEn: `Instant -${dropped}% Heat • -${effDailyCool}%/d extra cool • Street/Travel/Assets paused • $${HEAT_OPS_CONFIG.goDarkDailyUpkeep}/d`,
    severity: 'positive',
  });

  return next;
}

/** Early Exit from Go Dark (same-day abort reverts the exact instant drop). */
export function breakCoverEarly(state: GameState): GameState {
  const ops = normalizeHeatOpsState(state.heatOps);
  if (
    ops.layingLowDaysLeft <= 0 ||
    state.gameOver ||
    state.activeRaid ||
    state.activeTrial
  ) {
    return state;
  }

  const currentHeat = safeNonNeg(state.heat);
  const sameDayAbort = ops.layingLowDaysLeft >= HEAT_OPS_CONFIG.goDarkDays;
  const revertDelta =
    ops.goDarkImmediateDropped !== undefined
      ? ops.goDarkImmediateDropped
      : HEAT_OPS_CONFIG.goDarkImmediateCool;
  const nextHeat = sameDayAbort
    ? clamp(roundTo(currentHeat + revertDelta, 1), 0, 100)
    : currentHeat;

  let next = pushHeatLog(
    {
      ...state,
      heat: nextHeat,
      heatOps: {
        ...ops,
        layingLowDaysLeft: 0,
        goDarkImmediateDropped: 0,
      },
    },
    sameDayAbort ? 'warn' : 'info',
    sameDayAbort
      ? `ألغيت الاختفاء في نفس اليوم (0 ليالٍ مخفيًا) — تم إلغاء التبريد الفوري وعادت الحرارة إلى ${Math.round(nextHeat)}%.`
      : 'خرجت مبكرًا من المخبأ السري وعدت للشارع — السوق والسفر والمصانع مفتوحة الآن.',
    sameDayAbort
      ? `Aborted Go Dark on the same day (0 nights hidden) — instant cooling reverted (Heat back to ${Math.round(nextHeat)}%).`
      : 'Broke cover early and returned to the streets — Market, Travel & Assets unlocked.'
  );

  next = recordLedger(next, {
    category: 'empire',
    kind: 'heat_break_cover',
    cityId: state.cityId,
    titleAr: sameDayAbort ? 'إلغاء الاختفاء بنفس اليوم (تراجع التبريد)' : 'خروج مبكر من الاختفاء (Break Cover)',
    titleEn: sameDayAbort ? 'Aborted Go Dark Same-Day (Cool Reverted)' : 'Broke Cover Early (Exited Lay-Low)',
    detailAr: `العودة للنشاط بحرارة ${Math.round(nextHeat)}%`,
    detailEn: `Returned to active operations at ${Math.round(nextHeat)}% Heat`,
    severity: sameDayAbort ? 'warn' : 'neutral',
  });

  return next;
}

/** 2. Burn the Dossier (Federal Fixer — Clean Cash / Checking Only) */
export function burnFederalDossier(
  state: GameState,
  actorId: string = 'player'
): GameState {
  const status = getHeatOpsStatus(state, actorId);
  if (!status.dossierEligible) return state;

  const cost = status.dossierCost;
  let cleanCash = safeNonNeg(state.cleanCash);
  let checking = safeNonNeg(state.bank.checking);
  if (cleanCash >= cost) {
    cleanCash -= cost;
  } else {
    const rem = cost - cleanCash;
    cleanCash = 0;
    checking = Math.max(0, checking - rem);
  }

  const ops = normalizeHeatOpsState(state.heatOps);
  const currentHeat = safeNonNeg(state.heat);
  const nextHeat = Math.max(
    status.heatFloor,
    roundTo(currentHeat - HEAT_OPS_CONFIG.dossierCool, 1)
  );
  const dropped = Math.max(0, roundTo(currentHeat - nextHeat, 1));
  const nextSusp = clamp(
    roundTo(safeNonNeg(state.suspicion) + HEAT_OPS_CONFIG.dossierSuspicionGain, 1),
    0,
    100
  );

  let next = pushHeatLog(
    {
      ...state,
      cleanCash,
      bank: { ...state.bank, checking },
      heat: nextHeat,
      suspicion: nextSusp,
      heatOps: {
        ...ops,
        dossierCooldownUntil: state.day + HEAT_OPS_CONFIG.dossierCooldownDays,
        dossierBurnCount: status.dossierEscalationLevel + 1,
        lastDossierBurnDay: state.day,
      },
    },
    'success',
    `نجحت عملية طمس الملفات! دفعت $${formatUsd(cost)} (نضيف/بنك) وانخفضت الحرارة -${dropped}% (+${HEAT_OPS_CONFIG.dossierSuspicionGain}% شك مالي).`,
    `Burned the Federal Dossier! Paid $${formatUsd(cost)} (Clean/Checking) — Heat dropped -${dropped}% (+${HEAT_OPS_CONFIG.dossierSuspicionGain}% Suspicion).`
  );

  next = reduceWantedPoints(next, WANTED_CONFIG.dossierWantedReduction);
  next = recordLedger(
    next,
    {
      category: 'finance',
      kind: 'heat_burn_dossier',
      cityId: state.cityId,
      cashDelta: -cost,
      titleAr: `طمس الملفات الفيدرالية (-${dropped}% Heat / -${WANTED_CONFIG.dossierWantedReduction} WP)`,
      titleEn: `Burned Federal Dossier (-${dropped}% Heat / -${WANTED_CONFIG.dossierWantedReduction} WP)`,
      detailAr: `دُفع من الكاش النظيف/الجاري • +${HEAT_OPS_CONFIG.dossierSuspicionGain}% شك مالي`,
      detailEn: `Paid from Clean/Checking • +${HEAT_OPS_CONFIG.dossierSuspicionGain}% Audit Suspicion`,
      severity: 'warn',
    },
    { totalFinesAndBribes: cost }
  );

  return next;
}

/** Pure helper: deducts scapegoat operatives (1 Senior R3+ or 2 Mid R2+). */
function deductScapegoatOperatives(
  norm: ReturnType<typeof normalizeGangState>,
  useSenior: boolean
): {
  nextCombat: Record<CombatRankId, number>;
  nextRunners: Record<RunnerRankId, number>;
  fightersSacrificed: number;
} {
  const nextCombat = { ...norm.combatUnits };
  const nextRunners = { ...norm.runnerUnits };
  let fightersSacrificed = 0;

  const runnerOrder: RunnerRankId[] = useSenior
    ? ['lieutenants', 'capos']
    : ['couriers', 'lieutenants', 'capos'];
  const combatOrder: CombatRankId[] = useSenior
    ? ['militia', 'specops']
    : ['sicarios', 'militia', 'specops'];
  let rem = useSenior ? 1 : 2;

  for (const rId of runnerOrder) {
    if (rem <= 0) break;
    const avail = safeNonNegInt(nextRunners[rId]);
    if (avail > 0) {
      const take = Math.min(rem, avail);
      nextRunners[rId] -= take;
      rem -= take;
    }
  }
  for (const cId of combatOrder) {
    if (rem <= 0) break;
    const avail = safeNonNegInt(nextCombat[cId]);
    if (avail > 0) {
      const take = Math.min(rem, avail);
      nextCombat[cId] -= take;
      fightersSacrificed += take;
      rem -= take;
    }
  }
  return { nextCombat, nextRunners, fightersSacrificed };
}

/** Pure helper: sacrifices evidence cargo and trims any overweight remainder after runner loss (ENG-22). */
function sacrificeScapegoatCargo(
  state: GameState,
  nextGang: GameState['gang'],
  pocketVal: number
): { nextInv: GameState['inventory']; sacrificedUnits: number } {
  const nextInv = { ...state.inventory };
  const fullSacrifice = pocketVal < HEAT_OPS_CONFIG.scapegoatFullSacrificeCutoff;
  let sacrificedUnits = 0;

  for (const [cid, inv] of Object.entries(state.inventory || {})) {
    const qty = safeNonNegInt(inv?.qty);
    if (qty <= 0) continue;
    const take = fullSacrifice
      ? qty
      : Math.max(1, Math.ceil(qty * HEAT_OPS_CONFIG.scapegoatCargoShare));
    sacrificedUnits += take;
    const rem = qty - take;
    if (rem <= 0) delete nextInv[cid];
    else nextInv[cid] = { ...inv, qty: rem };
  }

  const newCargoCap = getCargoCapacity({ ...state, gang: nextGang });
  let excessWeight = roundTo(getCargoUsed(nextInv) - newCargoCap, 2);
  if (excessWeight > 0) {
    const remainingIds = Object.keys(nextInv).sort(
      (a, b) => (COMMODITY_MAP[b]?.weight ?? 1) - (COMMODITY_MAP[a]?.weight ?? 1)
    );
    for (const cid of remainingIds) {
      if (excessWeight <= 0) break;
      const inv = nextInv[cid];
      const w = COMMODITY_MAP[cid]?.weight ?? 1;
      if (!inv || inv.qty <= 0 || w <= 0) continue;
      const needUnits = Math.min(inv.qty, Math.ceil(excessWeight / w));
      if (needUnits <= 0) continue;
      sacrificedUnits += needUnits;
      excessWeight = roundTo(excessWeight - needUnits * w, 2);
      const rem = inv.qty - needUnits;
      if (rem <= 0) delete nextInv[cid];
      else nextInv[cid] = { ...inv, qty: rem };
    }
  }

  return { nextInv, sacrificedUnits };
}

/** 3. Preemptive Scapegoat (Rank 2+/3+ Operatives + Pocket Cargo) */
export function executePreemptiveScapegoat(
  state: GameState,
  actorId: string = 'player'
): GameState {
  const status = getHeatOpsStatus(state, actorId);
  if (!status.scapegoatEligible) return state;

  const norm = normalizeGangState(state.gang);
  const { nextCombat, nextRunners, fightersSacrificed } = deductScapegoatOperatives(
    norm,
    status.scapegoatUseSenior
  );
  const nextGang = normalizeGangState({
    ...norm,
    combatUnits: nextCombat,
    runnerUnits: nextRunners,
    loyalty: Math.max(HEAT_OPS_CONFIG.scapegoatLoyaltyFloor, norm.loyalty - HEAT_OPS_CONFIG.scapegoatLoyaltyHit),
  });
  const { nextInv, sacrificedUnits } = sacrificeScapegoatCargo(
    state,
    nextGang,
    status.scapegoatPocketVal
  );
  const clampedAssets = clampGarrisonAllocations(state.assets, nextGang.enforcers, nextGang.combatUnits);

  const ops = normalizeHeatOpsState(state.heatOps);
  const currentHeat = safeNonNeg(state.heat);
  const nextHeat = Math.max(
    status.heatFloor,
    roundTo(currentHeat - HEAT_OPS_CONFIG.scapegoatCool, 1)
  );
  const dropped = Math.max(0, roundTo(currentHeat - nextHeat, 1));

  let next: GameState = {
    ...state,
    heat: nextHeat,
    inventory: nextInv,
    gang: nextGang,
    assets: clampedAssets,
    heatOps: {
      ...ops,
      scapegoatCooldownUntil: state.day + HEAT_OPS_CONFIG.scapegoatCooldownDays,
    },
  };

  next = pushHeatLog(
    next,
    'warn',
    `كبش فداء استباقي! سلّمت كوادر و${sacrificedUnits} وحدة بضاعة — هبطت الحرارة -${dropped}% (-${HEAT_OPS_CONFIG.scapegoatLoyaltyHit} ولاء، -${HEAT_OPS_CONFIG.scapegoatRpPenalty} RP).`,
    `Preemptive Scapegoat executed! Handed over crew & ${sacrificedUnits} cargo unit(s) — Heat plunged -${dropped}% (-${HEAT_OPS_CONFIG.scapegoatLoyaltyHit} Loyalty, -${HEAT_OPS_CONFIG.scapegoatRpPenalty} RP).`
  );

  next = reduceWantedPoints(next, WANTED_CONFIG.scapegoatWantedReduction);
  next = shiftUnderworldRep(
    next,
    HEAT_OPS_CONFIG.scapegoatUnderworldPenalty,
    'تسليم رجالك ككبش فداء (سمعة قاسية)',
    'Sacrificed own crew as Preemptive Scapegoat'
  );
  next = penalizeReputation(next, {
    flatPenalty: HEAT_OPS_CONFIG.scapegoatRpPenalty,
    reasonAr: 'تسليم رجالك وبضاعتك ككبش فداء استباقي',
    reasonEn: 'Sacrificed crew & cargo as Preemptive Scapegoat',
    actorId,
  });

  next = recordLedger(
    next,
    {
      category: 'gang',
      kind: 'heat_scapegoat',
      cityId: state.cityId,
      qty: sacrificedUnits,
      titleAr: `كبش فداء استباقي (-${dropped}% Heat)`,
      titleEn: `Preemptive Scapegoat (-${dropped}% Heat)`,
      detailAr: `${status.scapegoatSummaryAr} • ${sacrificedUnits} وحدة بضاعة`,
      detailEn: `${status.scapegoatSummaryEn} • ${sacrificedUnits} cargo unit(s)`,
      severity: 'danger',
    },
    {
      ...(fightersSacrificed > 0 ? { totalFightersLost: fightersSacrificed } : {}),
      totalCargoDumpedUnits: sacrificedUnits,
    }
  );

  return next;
}
