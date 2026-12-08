import { COMBAT_RANKS, ENFORCER_TIERS, WEAPON_CATALOG, normalizeGangState } from '../data/upgrades';
import { deductWalletFunds } from './assetEconomics';
import { COUNCIL_V2_CONFIG, isActorCouncilSanctioned, isPaxMafiosaActive } from './councilDecrees';
import { recordLedger } from './ledger';
import { LOCAL_FORCE_CONSTANTS, canDeployHeavyWeapons } from './localForce';
import {
  clamp,
  formatUsd,
  isActionCrisisLocked,
  roundTo,
  safeFinite,
  safeNonNeg,
  safeNonNegInt,
} from './mathGuards';
import {
  GameState,
  PagerMessage,
  RivalArchetype,
  UnderworldAlignmentTier,
  UnderworldRepEvent,
  UnderworldRepState,
} from './types';

export type NormalizedUnderworldRepState = Required<UnderworldRepState>;

export const UNDERWORLD_REP_MIN = -1500;
export const UNDERWORLD_REP_MAX = 1500;
export const MIN_RIVAL_EXTORT_FLOOR = 5_000;

/**
 * Escalating non-linear thresholds (exact 5 vs 5 symmetry):
 *   Tier 1: ±100  (gap 100)
 *   Tier 2: ±275  (gap 175)
 *   Tier 3: ±525  (gap 250)
 *   Tier 4: ±875  (gap 350)
 *   Tier 5: ±1300 (gap 425, apex cap ±1500)
 */
export const UNDERWORLD_THRESHOLDS = [100, 275, 525, 875, 1300] as const;

export interface UnderworldTierSpec {
  tier: UnderworldAlignmentTier;
  side: 'infamy' | 'honor';
  level: 1 | 2 | 3 | 4 | 5;
  threshold: number;
  nameAr: string;
  nameEn: string;
  shortAr: string;
  shortEn: string;
  brokerTaxDelta: number;
  threatBonus: number;
  combatHireDiscount: number;
  councilWeightMult: number;
  vipContractsUnlocked: boolean;
  detersRivalExtortion: boolean;
}

export const UNDERWORLD_LADDER_INFAMY: readonly UnderworldTierSpec[] = [
  {
    tier: 'infamy_1',
    side: 'infamy',
    level: 1,
    threshold: 100,
    nameAr: 'بارد الدم',
    nameEn: 'Cold-Blooded',
    shortAr: 'بارد الدم',
    shortEn: 'Cold-Blooded',
    brokerTaxDelta: 0.03,
    threatBonus: 0.08,
    combatHireDiscount: 0.03,
    councilWeightMult: 0.98,
    vipContractsUnlocked: false,
    detersRivalExtortion: false,
  },
  {
    tier: 'infamy_2',
    side: 'infamy',
    level: 2,
    threshold: 275,
    nameAr: 'القاسي',
    nameEn: 'The Ruthless',
    shortAr: 'القاسي',
    shortEn: 'Ruthless',
    brokerTaxDelta: 0.06,
    threatBonus: 0.15,
    combatHireDiscount: 0.06,
    councilWeightMult: 0.96,
    vipContractsUnlocked: false,
    detersRivalExtortion: false,
  },
  {
    tier: 'infamy_3',
    side: 'infamy',
    level: 3,
    threshold: 525,
    nameAr: 'الجزار',
    nameEn: 'The Butcher',
    shortAr: 'الجزار',
    shortEn: 'Butcher',
    brokerTaxDelta: 0.09,
    threatBonus: 0.23,
    combatHireDiscount: 0.1,
    councilWeightMult: 0.93,
    vipContractsUnlocked: false,
    detersRivalExtortion: false,
  },
  {
    tier: 'infamy_4',
    side: 'infamy',
    level: 4,
    threshold: 875,
    nameAr: 'الوباء الأسود',
    nameEn: 'The Scourge',
    shortAr: 'الوباء',
    shortEn: 'Scourge',
    brokerTaxDelta: 0.11,
    threatBonus: 0.3,
    combatHireDiscount: 0.13,
    councilWeightMult: 0.91,
    vipContractsUnlocked: false,
    detersRivalExtortion: true,
  },
  {
    tier: 'infamy_5',
    side: 'infamy',
    level: 5,
    threshold: 1300,
    nameAr: 'الأسطورة الدموية',
    nameEn: 'The Infamous',
    shortAr: 'Infamous',
    shortEn: 'Infamous',
    brokerTaxDelta: 0.13,
    threatBonus: 0.38,
    combatHireDiscount: 0.16,
    councilWeightMult: 0.88,
    vipContractsUnlocked: false,
    detersRivalExtortion: true,
  },
];

export const UNDERWORLD_LADDER_HONOR: readonly UnderworldTierSpec[] = [
  {
    tier: 'honor_1',
    side: 'honor',
    level: 1,
    threshold: 100,
    nameAr: 'رجل كلمة',
    nameEn: 'Stand-Up Guy',
    shortAr: 'رجل كلمة',
    shortEn: 'Stand-Up',
    brokerTaxDelta: -0.02,
    threatBonus: -0.05,
    combatHireDiscount: 0,
    councilWeightMult: 1.05,
    vipContractsUnlocked: false,
    detersRivalExtortion: false,
  },
  {
    tier: 'honor_2',
    side: 'honor',
    level: 2,
    threshold: 275,
    nameAr: 'رجل شرف',
    nameEn: 'Man of Honor',
    shortAr: 'رجل شرف',
    shortEn: 'Man of Honor',
    brokerTaxDelta: -0.04,
    threatBonus: -0.1,
    combatHireDiscount: 0,
    councilWeightMult: 1.1,
    vipContractsUnlocked: false,
    detersRivalExtortion: false,
  },
  {
    tier: 'honor_3',
    side: 'honor',
    level: 3,
    threshold: 525,
    nameAr: 'المستشار الموثوق',
    nameEn: 'The Consigliere',
    shortAr: 'المستشار',
    shortEn: 'Consigliere',
    brokerTaxDelta: -0.06,
    threatBonus: -0.15,
    combatHireDiscount: 0,
    councilWeightMult: 1.16,
    vipContractsUnlocked: false,
    detersRivalExtortion: false,
  },
  {
    tier: 'honor_4',
    side: 'honor',
    level: 4,
    threshold: 875,
    nameAr: 'الراعي الكبير',
    nameEn: 'The Patron',
    shortAr: 'الراعي',
    shortEn: 'The Patron',
    brokerTaxDelta: -0.07,
    threatBonus: -0.2,
    combatHireDiscount: 0,
    councilWeightMult: 1.22,
    vipContractsUnlocked: true,
    detersRivalExtortion: false,
  },
  {
    tier: 'honor_5',
    side: 'honor',
    level: 5,
    threshold: 1300,
    nameAr: 'فوق الشبهات',
    nameEn: 'The Untouchable',
    shortAr: 'فوق الشبهات',
    shortEn: 'Untouchable',
    brokerTaxDelta: -0.09,
    threatBonus: -0.25,
    combatHireDiscount: 0,
    councilWeightMult: 1.3,
    vipContractsUnlocked: true,
    detersRivalExtortion: false,
  },
];

export const UNDERWORLD_WASH_CONFIG = {
  tributeShift: 140,
  tributeMinCost: 10_000,
  tributeMaxCost: 120_000,
  tributeWealthRate: 0.025,
  tributeRelationBoost: 4,
  bloodStatementShift: -150,
  bloodStatementCost: 8_000,
  bloodStatementMinEnforcers: 2,
  bloodStatementHeatGain: 8,
  bloodStatementLoyaltyGain: 4,
  washCooldownDays: 4,
  familyActionCooldownDays: 3,
};

export const UNDERWORLD_CONSTANTS = {
  historyCap: 30,
  pagerLogCap: 60,
  roundStep: 100,
  giftMinCost: 5_000,
  giftMaxCost: 30_000,
  giftWealthRate: 0.05,
  giftRelationBoost: 18,
  giftHonorShift: 45,
  extortMinTarget: 4_000,
  extortMaxTarget: 35_000,
  extortWealthRate: 0.06,
  extortMinFreeEnforcers: 2,
  extortFallbackDonFp: 120,
  extortMinDonFpRef: 40,
  extortDonFpScale: 0.6,
  extortMinLeverageMult: 0.15,
  extortMinPayout: 500,
  extortHeatGain: 6,
  extortRelationDrop: 25,
  extortDonMinCash: 1_000,
  extortGraceSanctionDays: 15,
  extortGrievanceDays: 15,
  extortGrievanceCap: 40,
  extortGraceInfamyShift: -350,
  extortBaseInfamyShift: -85,
  intimidationWeaponWeight: 0.75,
} as const;

export interface UnderworldAlignmentProfile {
  tier: UnderworldAlignmentTier;
  side: 'infamy' | 'neutral' | 'honor';
  level: 0 | 1 | 2 | 3 | 4 | 5;
  nameAr: string;
  nameEn: string;
  shortAr: string;
  shortEn: string;
  nextTierNameAr: string | null;
  nextTierNameEn: string | null;
  pointsToNext: number;
  tierProgressPct: number;
  brokerTaxDelta: number;
  threatBonus: number;
  combatHireDiscount: number;
  councilWeightMult: number;
  vipContractsUnlocked: boolean;
  detersRivalExtortion: boolean;
  isApexInfamy: boolean;
  isApexHonor: boolean;
}

export function createInitialUnderworldRep(): NormalizedUnderworldRepState {
  return {
    score: 0,
    eventSeq: 0,
    history: [],
    washCooldownUntil: 1,
    familyActionCooldownUntil: 1,
  };
}

export function normalizeUnderworldRepState(
  u?: Partial<UnderworldRepState> | null
): NormalizedUnderworldRepState {
  if (!u || typeof u !== 'object') return createInitialUnderworldRep();
  const score = Math.round(clamp(safeFinite(u.score, 0), UNDERWORLD_REP_MIN, UNDERWORLD_REP_MAX));
  const history: UnderworldRepEvent[] = [];
  if (Array.isArray(u.history)) {
    for (const e of u.history) {
      if (history.length >= UNDERWORLD_CONSTANTS.historyCap) break;
      if (!e || typeof e !== 'object' || typeof e.id !== 'string' || !e.id.trim()) continue;
      const rawDelta = Number(e.delta);
      if (!Number.isFinite(rawDelta)) continue;
      history.push({
        id: e.id.slice(0, 64),
        day: Math.max(1, safeNonNegInt(e.day, 1)),
        delta: Math.round(clamp(rawDelta, UNDERWORLD_REP_MIN, UNDERWORLD_REP_MAX)),
        reasonAr: typeof e.reasonAr === 'string' ? e.reasonAr.slice(0, 160) : '',
        reasonEn: typeof e.reasonEn === 'string' ? e.reasonEn.slice(0, 160) : '',
      });
    }
  }
  const rawSeq = Number(u.eventSeq);
  const eventSeq = Number.isFinite(rawSeq) ? Math.max(history.length, Math.floor(rawSeq)) : history.length;
  return {
    score,
    eventSeq,
    history,
    washCooldownUntil: Math.max(1, safeNonNegInt(u.washCooldownUntil, 1)),
    familyActionCooldownUntil: Math.max(1, safeNonNegInt(u.familyActionCooldownUntil, 1)),
  };
}

export function getUnderworldAlignment(score: number): UnderworldAlignmentProfile {
  const s = Math.round(clamp(safeFinite(score, 0), UNDERWORLD_REP_MIN, UNDERWORLD_REP_MAX));
  const abs = Math.abs(s);

  if (abs < UNDERWORLD_THRESHOLDS[0]) {
    return {
      tier: 'neutral',
      side: 'neutral',
      level: 0,
      nameAr: 'غير مُصنَّف (Unmarked)',
      nameEn: 'Unmarked',
      shortAr: 'محايد',
      shortEn: 'Unmarked',
      nextTierNameAr: s < 0 ? UNDERWORLD_LADDER_INFAMY[0].nameAr : UNDERWORLD_LADDER_HONOR[0].nameAr,
      nextTierNameEn: s < 0 ? UNDERWORLD_LADDER_INFAMY[0].nameEn : UNDERWORLD_LADDER_HONOR[0].nameEn,
      pointsToNext: UNDERWORLD_THRESHOLDS[0] - abs,
      tierProgressPct: Math.round((abs / UNDERWORLD_THRESHOLDS[0]) * 100),
      brokerTaxDelta: 0,
      threatBonus: 0,
      combatHireDiscount: 0,
      councilWeightMult: 1.0,
      vipContractsUnlocked: false,
      detersRivalExtortion: false,
      isApexInfamy: false,
      isApexHonor: false,
    };
  }

  const ladder = s < 0 ? UNDERWORLD_LADDER_INFAMY : UNDERWORLD_LADDER_HONOR;
  let activeIdx = 0;
  for (let i = ladder.length - 1; i >= 0; i--) {
    if (abs >= ladder[i].threshold) {
      activeIdx = i;
      break;
    }
  }
  const cur = ladder[activeIdx];
  const nextSpec = activeIdx < ladder.length - 1 ? ladder[activeIdx + 1] : null;
  const span = nextSpec ? nextSpec.threshold - cur.threshold : UNDERWORLD_REP_MAX - cur.threshold;
  const progInTier = abs - cur.threshold;
  const tierProgressPct = clamp(Math.round((progInTier / Math.max(1, span)) * 100), 0, 100);

  return {
    tier: cur.tier,
    side: cur.side,
    level: cur.level,
    nameAr: cur.nameAr,
    nameEn: cur.nameEn,
    shortAr: cur.shortAr,
    shortEn: cur.shortEn,
    nextTierNameAr: nextSpec ? nextSpec.nameAr : null,
    nextTierNameEn: nextSpec ? nextSpec.nameEn : null,
    pointsToNext: nextSpec ? Math.max(0, nextSpec.threshold - abs) : 0,
    tierProgressPct,
    brokerTaxDelta: cur.brokerTaxDelta,
    threatBonus: cur.threatBonus,
    combatHireDiscount: cur.combatHireDiscount,
    councilWeightMult: cur.councilWeightMult,
    vipContractsUnlocked: cur.vipContractsUnlocked,
    detersRivalExtortion: cur.detersRivalExtortion,
    isApexInfamy: cur.tier === 'infamy_5',
    isApexHonor: cur.tier === 'honor_5',
  };
}

export function getPlayerUnderworldAlignment(state: GameState): UnderworldAlignmentProfile {
  return getUnderworldAlignment(normalizeUnderworldRepState(state.underworldRep).score);
}

export function getFamilyAlignmentAffinity(archetype: RivalArchetype): {
  labelAr: string;
  labelEn: string;
  prefers: 'honor' | 'infamous' | 'neutral';
} {
  switch (archetype) {
    case 'whale':
    case 'ghost':
    case 'shark':
      return {
        labelAr: 'يفضّل أهل الشرف والعهد',
        labelEn: 'Favors Honor Code',
        prefers: 'honor',
      };
    case 'enforcer':
    case 'snitch':
      return {
        labelAr: 'يخشى القسوة والدموية',
        labelEn: 'Respects Fear & Infamy',
        prefers: 'infamous',
      };
    default:
      return {
        labelAr: 'براغماتي (متوازن)',
        labelEn: 'Pragmatic (Balanced)',
        prefers: 'neutral',
      };
  }
}

export function shiftUnderworldRep(
  state: GameState,
  delta: number,
  reasonAr: string,
  reasonEn: string
): GameState {
  const cur = normalizeUnderworldRepState(state.underworldRep);
  const d = Math.round(safeFinite(delta, 0));
  if (d === 0) return state;
  const nextScore = clamp(cur.score + d, UNDERWORLD_REP_MIN, UNDERWORLD_REP_MAX);
  const actualDelta = nextScore - cur.score;
  if (actualDelta === 0) return state;

  const nextEventSeq = cur.eventSeq + 1;
  const ev: UnderworldRepEvent = {
    id: `urep_${state.day}_${nextEventSeq}_${nextScore}`,
    day: state.day,
    delta: actualDelta,
    reasonAr,
    reasonEn,
  };
  return {
    ...state,
    underworldRep: {
      ...cur,
      score: nextScore,
      eventSeq: nextEventSeq,
      history: [ev, ...cur.history].slice(0, UNDERWORLD_CONSTANTS.historyCap),
    },
  };
}

function pushMafiaLog(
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
      { id: `mafia-${state.day}-${nextSeq}`, day: state.day, type, textAr, textEn },
      ...state.pagerLog,
    ].slice(0, UNDERWORLD_CONSTANTS.pagerLogCap),
  };
}

/** NaN-safe wallet spend delegating to single-source `deductWalletFunds`. */
function spendMafiaFunds(state: GameState, cost: number): GameState | null {
  const paid = deductWalletFunds(
    {
      dirtyCash: state.dirtyCash,
      cleanCash: state.cleanCash,
      checking: state.bank?.checking ?? 0,
    },
    cost,
    true
  );
  if (!paid) return null;
  return {
    ...state,
    dirtyCash: paid.dirtyCash,
    cleanCash: paid.cleanCash,
    bank: { ...state.bank, checking: paid.checking },
  };
}

export function getUnderworldTributeCost(state: GameState): number {
  const approxWealth =
    safeNonNeg(state.dirtyCash) +
    safeNonNeg(state.cleanCash) +
    safeNonNeg(state.bank?.checking) +
    safeNonNeg(state.bank?.offshore) -
    safeNonNeg(state.debt);
  const raw = clamp(
    Math.max(0, approxWealth) * UNDERWORLD_WASH_CONFIG.tributeWealthRate,
    UNDERWORLD_WASH_CONFIG.tributeMinCost,
    UNDERWORLD_WASH_CONFIG.tributeMaxCost
  );
  return Math.round(raw / UNDERWORLD_CONSTANTS.roundStep) * UNDERWORLD_CONSTANTS.roundStep;
}

function executeHonorTribute(state: GameState, cur: NormalizedUnderworldRepState): GameState {
  const cost = getUnderworldTributeCost(state);
  const paid = spendMafiaFunds(state, cost);
  if (!paid) return state;

  const nextRivals = paid.rivals.map((r) => ({
    ...r,
    relation: Math.min(100, r.relation + UNDERWORLD_WASH_CONFIG.tributeRelationBoost),
  }));
  let next: GameState = {
    ...paid,
    rivals: nextRivals,
    underworldRep: {
      ...cur,
      washCooldownUntil: state.day + UNDERWORLD_WASH_CONFIG.washCooldownDays,
    },
  };
  next = shiftUnderworldRep(
    next,
    UNDERWORLD_WASH_CONFIG.tributeShift,
    'توزيعات شرف ومجاملات لعائلات المافيا',
    'Underworld Tribute & goodwill favors for Mafia families'
  );
  next = pushMafiaLog(
    next,
    'success',
    `غسيل سمعة المافيا: قدّمت توزيعات بقيمة $${formatUsd(cost)} (+${UNDERWORLD_WASH_CONFIG.tributeShift} نحو الشرف والمكانة و+${UNDERWORLD_WASH_CONFIG.tributeRelationBoost} علاقات).`,
    `Underworld Tribute: Distributed $${formatUsd(cost)} in syndicate favors (+${UNDERWORLD_WASH_CONFIG.tributeShift} Honor & +${UNDERWORLD_WASH_CONFIG.tributeRelationBoost} family relations).`
  );
  return recordLedger(
    next,
    {
      category: 'empire',
      kind: 'underworld_tribute',
      cityId: state.cityId,
      cashDelta: -cost,
      titleAr: 'توزيعات غسيل سمعة المافيا (+Honor)',
      titleEn: 'Underworld Tribute (+Honor)',
      detailAr: `+${UNDERWORLD_WASH_CONFIG.tributeShift} نقاط شرف • +${UNDERWORLD_WASH_CONFIG.tributeRelationBoost} علاقات العائلات`,
      detailEn: `+${UNDERWORLD_WASH_CONFIG.tributeShift} Honor UP • +${UNDERWORLD_WASH_CONFIG.tributeRelationBoost} family relations`,
      severity: 'positive',
    },
    { totalFinesAndBribes: cost }
  );
}

function executeBloodStatement(state: GameState, cur: NormalizedUnderworldRepState): GameState {
  if (safeNonNegInt(state.heatOps?.layingLowDaysLeft) > 0) return state;
  const normGang = normalizeGangState(state.gang);
  if (normGang.enforcers < UNDERWORLD_WASH_CONFIG.bloodStatementMinEnforcers) return state;

  const cost = UNDERWORLD_WASH_CONFIG.bloodStatementCost;
  const paid = spendMafiaFunds(state, cost);
  if (!paid) return state;

  const prevHeat = safeNonNeg(state.heat);
  const nextHeat = clamp(
    roundTo(safeNonNeg(paid.heat) + UNDERWORLD_WASH_CONFIG.bloodStatementHeatGain, 1),
    0,
    100
  );
  const nextGang = normalizeGangState({
    ...normGang,
    loyalty: Math.min(100, normGang.loyalty + UNDERWORLD_WASH_CONFIG.bloodStatementLoyaltyGain),
  });
  let next: GameState = {
    ...paid,
    heat: nextHeat,
    gang: nextGang,
    underworldRep: {
      ...cur,
      washCooldownUntil: state.day + UNDERWORLD_WASH_CONFIG.washCooldownDays,
    },
  };
  next = shiftUnderworldRep(
    next,
    UNDERWORLD_WASH_CONFIG.bloodStatementShift,
    'استعراض قوة دموي في الشارع (Blood Statement)',
    'Armed street show of force (Blood Statement)'
  );
  next = pushMafiaLog(
    next,
    'warn',
    `استعراض قوة دموي: فرضت الرهبة في الشارع (${UNDERWORLD_WASH_CONFIG.bloodStatementShift} نحو Infamy، +${UNDERWORLD_WASH_CONFIG.bloodStatementLoyaltyGain} ولاء، +${UNDERWORLD_WASH_CONFIG.bloodStatementHeatGain}% Heat).`,
    `Blood Statement: Projected ruthless dread (${UNDERWORLD_WASH_CONFIG.bloodStatementShift} Infamy, +${UNDERWORLD_WASH_CONFIG.bloodStatementLoyaltyGain} Loyalty, +${UNDERWORLD_WASH_CONFIG.bloodStatementHeatGain}% Heat).`
  );
  return recordLedger(
    next,
    {
      category: 'gang',
      kind: 'underworld_blood_statement',
      cityId: state.cityId,
      cashDelta: -cost,
      heatDelta: roundTo(nextHeat - prevHeat, 1),
      loyaltyDelta: UNDERWORLD_WASH_CONFIG.bloodStatementLoyaltyGain,
      titleAr: 'استعراض قوة دموي (+Infamy)',
      titleEn: 'Blood Statement (+Infamy)',
      detailAr: `${UNDERWORLD_WASH_CONFIG.bloodStatementShift} نقاط رهبة • +${UNDERWORLD_WASH_CONFIG.bloodStatementHeatGain}% Heat`,
      detailEn: `${UNDERWORLD_WASH_CONFIG.bloodStatementShift} Infamy UP • +${UNDERWORLD_WASH_CONFIG.bloodStatementHeatGain}% Heat`,
      severity: 'warn',
    },
    { totalGangSpend: cost }
  );
}

/**
 * Reputation Washing / Steering:
 * - 'honor' (alias 'revered'): Underworld Tribute (+140 UP toward Honor/Untouchable & +4 family relations)
 * - 'infamous': Blood Statement (-150 UP toward Infamy/The Infamous, +4 loyalty, +8% Heat)
 */
export function washUnderworldReputation(
  state: GameState,
  direction: 'honor' | 'infamous' | 'revered'
): GameState {
  if (isActionCrisisLocked(state)) return state;
  const cur = normalizeUnderworldRepState(state.underworldRep);
  if (state.day < cur.washCooldownUntil) return state;

  if (direction === 'honor' || direction === 'revered') {
    return executeHonorTribute(state, cur);
  }
  if (direction === 'infamous') {
    return executeBloodStatement(state, cur);
  }
  return state;
}

export function getFamilyGiftCost(rivalNetWorth: number): number {
  const c = UNDERWORLD_CONSTANTS;
  const raw = clamp(safeNonNeg(rivalNetWorth) * c.giftWealthRate, c.giftMinCost, c.giftMaxCost);
  return Math.round(raw / c.roundStep) * c.roundStep;
}

export function getFamilyExtortPayout(rivalNetWorth: number): number {
  const c = UNDERWORLD_CONSTANTS;
  const nw = safeNonNeg(rivalNetWorth);
  const surplus = Math.max(0, Math.floor(nw - MIN_RIVAL_EXTORT_FLOOR));
  if (surplus <= 0) return 0;
  const target =
    Math.round(clamp(nw * c.extortWealthRate, c.extortMinTarget, c.extortMaxTarget) / c.roundStep) *
    c.roundStep;
  return Math.min(surplus, target);
}

export function executeFamilyGift(state: GameState, rivalId: string): GameState {
  if (isActionCrisisLocked(state)) return state;
  const cur = normalizeUnderworldRepState(state.underworldRep);
  if (state.day < cur.familyActionCooldownUntil) return state;
  const target = state.rivals.find((r) => r.id === rivalId);
  if (!target) return state;

  const c = UNDERWORLD_CONSTANTS;
  const cost = getFamilyGiftCost(target.netWorth);
  const paid = spendMafiaFunds(state, cost);
  if (!paid) return state;

  const nextRivals = paid.rivals.map((r) =>
    r.id === rivalId ? { ...r, relation: Math.min(100, r.relation + c.giftRelationBoost) } : r
  );
  let nextSyndicateWorld = paid.syndicateWorld;
  const giftedDon = paid.syndicateWorld?.dons?.[rivalId];
  if (paid.syndicateWorld && giftedDon && giftedDon.sponsorId) {
    nextSyndicateWorld = {
      ...paid.syndicateWorld,
      dons: {
        ...paid.syndicateWorld.dons,
        [rivalId]: {
          ...giftedDon,
          sponsorLoyalty: Math.min(100, (giftedDon.sponsorLoyalty ?? 70) + 15),
          ambition: Math.max(0, (giftedDon.ambition ?? 25) - 10),
        },
      },
    };
  }
  let next: GameState = {
    ...paid,
    rivals: nextRivals,
    ...(nextSyndicateWorld ? { syndicateWorld: nextSyndicateWorld } : {}),
    underworldRep: {
      ...cur,
      familyActionCooldownUntil: state.day + UNDERWORLD_WASH_CONFIG.familyActionCooldownDays,
    },
  };
  next = shiftUnderworldRep(
    next,
    c.giftHonorShift,
    `هدية ولاء لعائلة ${target.nameAr}`,
    `Goodwill gift to ${target.nameEn}'s family`
  );
  next = pushMafiaLog(
    next,
    'success',
    `دبلوماسية المافيا: قدّمت هدية $${formatUsd(cost)} لـ ${target.nameAr} (+${c.giftRelationBoost} علاقة و+${c.giftHonorShift} شرف).`,
    `Mafia Diplomacy: Sent $${formatUsd(cost)} gift to ${target.nameEn} (+${c.giftRelationBoost} Relation & +${c.giftHonorShift} Honor UP).`
  );
  return recordLedger(
    next,
    {
      category: 'empire',
      kind: 'mafia_family_gift',
      cityId: target.cityId,
      cashDelta: -cost,
      titleAr: `هدية ولاء لـ ${target.nameAr}`,
      titleEn: `Mafia Gift to ${target.nameEn}`,
      detailAr: `+${c.giftRelationBoost} علاقة • +${c.giftHonorShift} نقاط شرف`,
      detailEn: `+${c.giftRelationBoost} Relation • +${c.giftHonorShift} Honor UP`,
      severity: 'positive',
    },
    { totalFinesAndBribes: cost }
  );
}

function getFreeEnforcersCount(state: GameState): number {
  const g = normalizeGangState(state.gang);
  const garrisoned = (state.assets || []).reduce((s, a) => s + safeNonNegInt(a.garrison), 0);
  return Math.max(0, g.enforcers - garrisoned);
}

function estimateFreeIntimidationFp(state: GameState, freeFighters: number): number {
  if (freeFighters <= 0) return 0;
  const g = normalizeGangState(state.gang);
  const tierIdx = clamp(safeNonNegInt(g.enforcerTier, 1) - 1, 0, ENFORCER_TIERS.length - 1);
  const tierMult = ENFORCER_TIERS[tierIdx]?.multiplier ?? 1.0;

  let baseFp = 0;
  let slots = freeFighters;
  for (const rank of [...COMBAT_RANKS].reverse()) {
    const cnt = Math.min(slots, safeNonNegInt(g.combatUnits[rank.id]));
    baseFp += cnt * rank.baseFirepower;
    slots -= cnt;
  }

  const canUseHeavy = canDeployHeavyWeapons(state);
  let weaponFp = 0;
  let wSlots = freeFighters;
  for (const w of [...WEAPON_CATALOG].reverse()) {
    if (wSlots <= 0) break;
    if (!w.portable && !canUseHeavy) continue;
    const st = g.arsenal[w.id];
    if (!st || st.qty <= 0 || st.condition <= LOCAL_FORCE_CONSTANTS.jammedConditionMax) continue;
    const ammoSupported = Math.floor(safeNonNeg(st.ammo) / Math.max(1, w.ammoPerFight));
    const used = Math.min(wSlots, safeNonNegInt(st.qty), ammoSupported);
    if (used <= 0) continue;
    weaponFp += used * w.firepower * (st.condition / 100);
    wSlots -= used;
  }
  return Math.round((baseFp + weaponFp * UNDERWORLD_CONSTANTS.intimidationWeaponWeight) * tierMult);
}

export function executeFamilyExtort(state: GameState, rivalId: string): GameState {
  if (isActionCrisisLocked(state) || safeNonNegInt(state.heatOps?.layingLowDaysLeft) > 0) {
    return state;
  }
  const cur = normalizeUnderworldRepState(state.underworldRep);
  if (state.day < cur.familyActionCooldownUntil) return state;

  const c = UNDERWORLD_CONSTANTS;
  const freeEnforcers = getFreeEnforcersCount(state);
  if (freeEnforcers < c.extortMinFreeEnforcers) return state;
  const target = state.rivals.find((r) => r.id === rivalId);
  if (!target) return state;

  const basePayout = getFamilyExtortPayout(target.netWorth);
  if (basePayout <= 0) return state;

  const donActor = state.syndicateWorld?.dons?.[rivalId];
  const donFp = safeNonNeg(donActor?.firepower, c.extortFallbackDonFp) || c.extortFallbackDonFp;
  const playerFp = estimateFreeIntimidationFp(state, freeEnforcers);
  const leverageMult = clamp(
    playerFp / Math.max(c.extortMinDonFpRef, donFp * c.extortDonFpScale),
    c.extortMinLeverageMult,
    1.0
  );
  const payout = Math.max(
    c.extortMinPayout,
    Math.round((basePayout * leverageMult) / c.roundStep) * c.roundStep
  );

  const prevHeat = safeNonNeg(state.heat);
  const nextHeat = clamp(roundTo(prevHeat + c.extortHeatGain, 1), 0, 100);
  const nextRivals = state.rivals.map((r) =>
    r.id === rivalId
      ? {
          ...r,
          netWorth: Math.max(MIN_RIVAL_EXTORT_FLOOR, safeNonNeg(r.netWorth) - payout),
          relation: Math.max(-100, r.relation - c.extortRelationDrop),
        }
      : r
  );

  const nextSyndicateWorld = state.syndicateWorld
    ? {
        ...state.syndicateWorld,
        dons: donActor
          ? {
              ...state.syndicateWorld.dons,
              [rivalId]: {
                ...donActor,
                cash: Math.max(c.extortDonMinCash, safeNonNeg(donActor.cash) - payout),
                netWorth: Math.max(MIN_RIVAL_EXTORT_FLOOR, safeNonNeg(donActor.netWorth) - payout),
                relation: Math.max(-100, donActor.relation - c.extortRelationDrop),
              },
            }
          : state.syndicateWorld.dons,
      }
    : state.syndicateWorld;

  const isDomination = state.gameMode === 'domination';
  const sanctionedTarget = isActorCouncilSanctioned(state.council, rivalId, state.day);
  const brokeGrace =
    isDomination &&
    Boolean(donActor?.commissionGraceUntilDay && state.day < donActor.commissionGraceUntilDay) &&
    !sanctionedTarget;
  const brokePax = isDomination && isPaxMafiosaActive(state.council, state.day) && !sanctionedTarget;

  const nextWarfare = state.warfare
    ? {
        ...state.warfare,
        sanctionedUntilDay: brokeGrace
          ? Math.max(state.warfare.sanctionedUntilDay, state.day + c.extortGraceSanctionDays)
          : state.warfare.sanctionedUntilDay,
        grievances: [
          ...state.warfare.grievances,
          {
            id: `cb-extort-${rivalId}-player-${state.day}`,
            victimId: rivalId,
            againstId: 'player',
            reasonAr: `فرض خاوة قسرية (-$${formatUsd(payout)})`,
            reasonEn: `Forced extortion tribute (-$${formatUsd(payout)})`,
            createdDay: state.day,
            expiresDay: state.day + c.extortGrievanceDays,
            consumed: false,
          },
        ].slice(-c.extortGrievanceCap),
      }
    : state.warfare;

  let next: GameState = {
    ...state,
    dirtyCash: safeNonNeg(state.dirtyCash) + payout,
    heat: nextHeat,
    rivals: nextRivals,
    syndicateWorld: nextSyndicateWorld,
    warfare: nextWarfare,
    underworldRep: {
      ...cur,
      familyActionCooldownUntil: state.day + UNDERWORLD_WASH_CONFIG.familyActionCooldownDays,
    },
  };
  const uwShift = brokePax
    ? COUNCIL_V2_CONFIG.paxMafiosaBreakInfamy
    : brokeGrace
    ? c.extortGraceInfamyShift
    : c.extortBaseInfamyShift;
  next = shiftUnderworldRep(
    next,
    uwShift,
    brokePax
      ? `خرق هدنة المجلس بابتزاز ${target.nameAr}`
      : brokeGrace
      ? `خرق حصانة الدم بابتزاز ${target.nameAr}`
      : `فرض خاوة قسرية على عائلة ${target.nameAr}`,
    brokePax
      ? `Broke Pax Mafiosa by extorting ${target.nameEn}`
      : brokeGrace
      ? `Violated Blood Law Grace by extorting ${target.nameEn}`
      : `Extorted tribute from ${target.nameEn}'s family`
  );
  next = pushMafiaLog(
    next,
    'warn',
    `ابتزاز عائلات: فرضت إتاوة قسرية +$${formatUsd(payout)} على ${target.nameAr} (-${c.extortRelationDrop} علاقة، ${uwShift} رهبة، +${c.extortHeatGain}% Heat).`,
    `Family Extortion: Extracted +$${formatUsd(payout)} from ${target.nameEn} (-${c.extortRelationDrop} Relation, ${uwShift} Infamy UP, +${c.extortHeatGain}% Heat).`
  );
  return recordLedger(
    next,
    {
      category: 'gang',
      kind: 'mafia_family_extort',
      cityId: target.cityId,
      cashDelta: payout,
      heatDelta: roundTo(nextHeat - prevHeat, 1),
      titleAr: `فرض خاوة على ${target.nameAr}`,
      titleEn: `Extorted ${target.nameEn}`,
      detailAr: `+$${formatUsd(payout)} كاش قذر • -${c.extortRelationDrop} علاقة • ${uwShift} Infamy`,
      detailEn: `+$${formatUsd(payout)} Dirty Cash • -${c.extortRelationDrop} Relation • ${uwShift} Infamy UP`,
      severity: 'warn',
    },
    { totalPassiveIncome: payout }
  );
}
