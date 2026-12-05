import { normalizeGangState } from '../data/upgrades';
import {
  GameState,
  PagerMessage,
  RivalArchetype,
  UnderworldAlignmentTier,
  UnderworldRepEvent,
  UnderworldRepState,
} from './types';
import { recordLedger } from './ledger';

export const UNDERWORLD_REP_MIN = -1500;
export const UNDERWORLD_REP_MAX = 1500;

let underworldEventSeq = 0;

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
  threshold: number; // Always positive magnitude (e.g. 100, 275, 525, 875, 1300)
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
  /** Additional (+) or discounted (-) underground broker tax (-0.09..+0.13) */
  brokerTaxDelta: number;
  /** Bonus (+) or penalty (-) to Direct Threat intimidation odds (-0.25..+0.38) */
  threatBonus: number;
  /** Discount on hiring combat enforcers (0..0.16) */
  combatHireDiscount: number;
  /** Multiplier on Mafia Council voting/political clout (0.88..1.30) */
  councilWeightMult: number;
  /** Unlocks exclusive VIP Cartel Bulk tenders (The Patron +875 or The Untouchable +1300) */
  vipContractsUnlocked: boolean;
  /** Naturally deters rival Power Vacuum extortion (The Scourge -875 or The Infamous -1300) */
  detersRivalExtortion: boolean;
  /** True at Apex Infamy (The Infamous, -1300..-1500) */
  isApexInfamy: boolean;
  /** True at Apex Honor (The Untouchable, +1300..+1500) */
  isApexHonor: boolean;
}

export function createInitialUnderworldRep(): UnderworldRepState {
  return {
    score: 0,
    history: [],
    washCooldownUntil: 1,
    familyActionCooldownUntil: 1,
  };
}

export function normalizeUnderworldRepState(
  u?: Partial<UnderworldRepState> | null
): UnderworldRepState {
  if (!u || typeof u !== 'object') return createInitialUnderworldRep();
  const raw = Number(u.score);
  const score = Number.isFinite(raw)
    ? Math.max(UNDERWORLD_REP_MIN, Math.min(UNDERWORLD_REP_MAX, Math.round(raw)))
    : 0;
  const history: UnderworldRepEvent[] = [];
  if (Array.isArray(u.history)) {
    for (const e of u.history) {
      if (history.length >= 30) break;
      if (!e || typeof e !== 'object' || typeof e.id !== 'string' || !e.id.trim()) continue;
      const rawDelta = Number(e.delta);
      if (!Number.isFinite(rawDelta)) continue;
      history.push({
        id: e.id.slice(0, 64),
        day: Math.max(1, Math.floor(Number(e.day) || 1)),
        delta: Math.max(-1500, Math.min(1500, Math.round(rawDelta))),
        reasonAr: typeof e.reasonAr === 'string' ? e.reasonAr.slice(0, 160) : '',
        reasonEn: typeof e.reasonEn === 'string' ? e.reasonEn.slice(0, 160) : '',
      });
    }
  }
  return {
    score,
    history,
    washCooldownUntil: Math.max(1, Math.floor(Number(u.washCooldownUntil) || 1)),
    familyActionCooldownUntil: Math.max(1, Math.floor(Number(u.familyActionCooldownUntil) || 1)),
  };
}

export function getUnderworldAlignment(score: number): UnderworldAlignmentProfile {
  const s = Math.max(
    UNDERWORLD_REP_MIN,
    Math.min(UNDERWORLD_REP_MAX, Math.round(Number(score) || 0))
  );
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
  const tierProgressPct = Math.max(0, Math.min(100, Math.round((progInTier / Math.max(1, span)) * 100)));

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
  const d = Math.round(Number(delta) || 0);
  if (d === 0) return state;
  const nextScore = Math.max(
    UNDERWORLD_REP_MIN,
    Math.min(UNDERWORLD_REP_MAX, cur.score + d)
  );
  const actualDelta = nextScore - cur.score;
  if (actualDelta === 0) return state;

  underworldEventSeq += 1;
  const ev: UnderworldRepEvent = {
    id: `urep_${state.day}_${underworldEventSeq}_${nextScore}`,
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
      history: [ev, ...cur.history].slice(0, 30),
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
    ].slice(0, 60),
  };
}

function spendMafiaFunds(state: GameState, cost: number): GameState | null {
  const total = state.dirtyCash + state.cleanCash + state.bank.checking;
  if (total < cost) return null;
  let rem = cost;
  let dirtyCash = state.dirtyCash;
  let cleanCash = state.cleanCash;
  let checking = state.bank.checking;
  const takeDirty = Math.min(dirtyCash, rem);
  dirtyCash -= takeDirty;
  rem -= takeDirty;
  const takeClean = Math.min(cleanCash, rem);
  cleanCash -= takeClean;
  rem -= takeClean;
  if (rem > 0) checking = Math.max(0, checking - rem);
  return { ...state, dirtyCash, cleanCash, bank: { ...state.bank, checking } };
}

export function getUnderworldTributeCost(state: GameState): number {
  const approxWealth =
    state.dirtyCash +
    state.cleanCash +
    state.bank.checking +
    state.bank.offshore -
    state.debt;
  return (
    Math.round(
      Math.max(
        UNDERWORLD_WASH_CONFIG.tributeMinCost,
        Math.min(
          UNDERWORLD_WASH_CONFIG.tributeMaxCost,
          Math.max(0, approxWealth) * UNDERWORLD_WASH_CONFIG.tributeWealthRate
        )
      ) / 100
    ) * 100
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
  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending) {
    return state;
  }
  const cur = normalizeUnderworldRepState(state.underworldRep);
  if (state.day < (cur.washCooldownUntil ?? 1)) return state;

  if (direction === 'honor' || direction === 'revered') {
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
      `غسيل سمعة المافيا: قدّمت توزيعات بقيمة $${cost.toLocaleString()} (+${UNDERWORLD_WASH_CONFIG.tributeShift} نحو الشرف والمكانة و+${UNDERWORLD_WASH_CONFIG.tributeRelationBoost} علاقات).`,
      `Underworld Tribute: Distributed $${cost.toLocaleString()} in syndicate favors (+${UNDERWORLD_WASH_CONFIG.tributeShift} Honor & +${UNDERWORLD_WASH_CONFIG.tributeRelationBoost} family relations).`
    );
    next = recordLedger(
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
    return next;
  }

  // R3 Anti-Exploit: Armed street show of force cannot be run while hiding in Safe House (Go Dark)
  if ((state.heatOps?.layingLowDaysLeft ?? 0) > 0) return state;
  const normGang = normalizeGangState(state.gang);
  if (normGang.enforcers < UNDERWORLD_WASH_CONFIG.bloodStatementMinEnforcers) return state;
  const cost = UNDERWORLD_WASH_CONFIG.bloodStatementCost;
  const paid = spendMafiaFunds(state, cost);
  if (!paid) return state;

  const nextHeat = Math.min(
    100,
    Math.round((paid.heat + UNDERWORLD_WASH_CONFIG.bloodStatementHeatGain) * 10) / 10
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
  next = recordLedger(
    next,
    {
      category: 'gang',
      kind: 'underworld_blood_statement',
      cityId: state.cityId,
      cashDelta: -cost,
      heatDelta: nextHeat - state.heat,
      loyaltyDelta: UNDERWORLD_WASH_CONFIG.bloodStatementLoyaltyGain,
      titleAr: 'استعراض قوة دموي (+Infamy)',
      titleEn: 'Blood Statement (+Infamy)',
      detailAr: `${UNDERWORLD_WASH_CONFIG.bloodStatementShift} نقاط رهبة • +${UNDERWORLD_WASH_CONFIG.bloodStatementHeatGain}% Heat`,
      detailEn: `${UNDERWORLD_WASH_CONFIG.bloodStatementShift} Infamy UP • +${UNDERWORLD_WASH_CONFIG.bloodStatementHeatGain}% Heat`,
      severity: 'warn',
    },
    { totalGangSpend: cost }
  );
  return next;
}

export function getFamilyGiftCost(rivalNetWorth: number): number {
  return Math.round(Math.max(5_000, Math.min(30_000, rivalNetWorth * 0.05)) / 100) * 100;
}

export const MIN_RIVAL_EXTORT_FLOOR = 5_000;

export function getFamilyExtortPayout(rivalNetWorth: number): number {
  const surplus = Math.max(0, Math.floor(rivalNetWorth - MIN_RIVAL_EXTORT_FLOOR));
  if (surplus <= 0) return 0;
  const target = Math.round(Math.max(4_000, Math.min(35_000, rivalNetWorth * 0.06)) / 100) * 100;
  return Math.min(surplus, target);
}

export function executeFamilyGift(state: GameState, rivalId: string): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending) {
    return state;
  }
  const cur = normalizeUnderworldRepState(state.underworldRep);
  if (state.day < (cur.familyActionCooldownUntil ?? 1)) return state;
  const target = state.rivals.find((r) => r.id === rivalId);
  if (!target) return state;

  const cost = getFamilyGiftCost(target.netWorth);
  const paid = spendMafiaFunds(state, cost);
  if (!paid) return state;

  const nextRivals = paid.rivals.map((r) =>
    r.id === rivalId ? { ...r, relation: Math.min(100, r.relation + 18) } : r
  );
  let next: GameState = {
    ...paid,
    rivals: nextRivals,
    underworldRep: {
      ...cur,
      familyActionCooldownUntil: state.day + UNDERWORLD_WASH_CONFIG.familyActionCooldownDays,
    },
  };
  next = shiftUnderworldRep(
    next,
    45,
    `هدية ولاء لعائلة ${target.nameAr}`,
    `Goodwill gift to ${target.nameEn}'s family`
  );
  next = pushMafiaLog(
    next,
    'success',
    `دبلوماسية المافيا: قدّمت هدية $${cost.toLocaleString()} لـ ${target.nameAr} (+18 علاقة و+45 شرف).`,
    `Mafia Diplomacy: Sent $${cost.toLocaleString()} gift to ${target.nameEn} (+18 Relation & +45 Honor UP).`
  );
  next = recordLedger(
    next,
    {
      category: 'empire',
      kind: 'mafia_family_gift',
      cityId: target.cityId,
      cashDelta: -cost,
      titleAr: `هدية ولاء لـ ${target.nameAr}`,
      titleEn: `Mafia Gift to ${target.nameEn}`,
      detailAr: '+18 علاقة • +45 نقاط شرف',
      detailEn: '+18 Relation • +45 Honor UP',
      severity: 'positive',
    },
    { totalFinesAndBribes: cost }
  );
  return next;
}

export function executeFamilyExtort(state: GameState, rivalId: string): GameState {
  if (
    state.gameOver ||
    state.activeRaid ||
    state.activeTrial ||
    state.council?.electionPending ||
    (state.heatOps?.layingLowDaysLeft ?? 0) > 0
  ) {
    return state;
  }
  const cur = normalizeUnderworldRepState(state.underworldRep);
  if (state.day < (cur.familyActionCooldownUntil ?? 1)) return state;
  const normGang = normalizeGangState(state.gang);
  if (normGang.enforcers < 2) return state;
  const target = state.rivals.find((r) => r.id === rivalId);
  if (!target) return state;

  const payout = getFamilyExtortPayout(target.netWorth);
  if (payout <= 0) return state;
  const nextHeat = Math.min(100, Math.round((state.heat + 6) * 10) / 10);
  const nextRivals = state.rivals.map((r) =>
    r.id === rivalId
      ? {
          ...r,
          netWorth: Math.max(5_000, r.netWorth - payout),
          relation: Math.max(-100, r.relation - 25),
        }
      : r
  );
  let next: GameState = {
    ...state,
    dirtyCash: state.dirtyCash + payout,
    heat: nextHeat,
    rivals: nextRivals,
    underworldRep: {
      ...cur,
      familyActionCooldownUntil: state.day + UNDERWORLD_WASH_CONFIG.familyActionCooldownDays,
    },
  };
  next = shiftUnderworldRep(
    next,
    -85,
    `فرض خاوة قسرية على عائلة ${target.nameAr}`,
    `Extorted tribute from ${target.nameEn}'s family`
  );
  next = pushMafiaLog(
    next,
    'warn',
    `ابتزاز عائلات: فرضت إتاوة قسرية +$${payout.toLocaleString()} على ${target.nameAr} (-25 علاقة، -85 رهبة، +6% Heat).`,
    `Family Extortion: Extracted +$${payout.toLocaleString()} from ${target.nameEn} (-25 Relation, -85 Infamy UP, +6% Heat).`
  );
  next = recordLedger(
    next,
    {
      category: 'gang',
      kind: 'mafia_family_extort',
      cityId: target.cityId,
      cashDelta: payout,
      heatDelta: nextHeat - state.heat,
      titleAr: `فرض خاوة على ${target.nameAr}`,
      titleEn: `Extorted ${target.nameEn}`,
      detailAr: `+$${payout.toLocaleString()} كاش قذر • -25 علاقة • -85 Infamy`,
      detailEn: `+$${payout.toLocaleString()} Dirty Cash • -25 Relation • -85 Infamy UP`,
      severity: 'warn',
    },
    { totalPassiveIncome: payout }
  );
  return next;
}
