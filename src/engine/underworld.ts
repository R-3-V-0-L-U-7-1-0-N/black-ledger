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

export const UNDERWORLD_REP_MIN = -100;
export const UNDERWORLD_REP_MAX = 100;

export const UNDERWORLD_WASH_CONFIG = {
  tributeShift: 18,
  tributeMinCost: 10_000,
  tributeMaxCost: 120_000,
  tributeWealthRate: 0.025,
  tributeRelationBoost: 4,
  bloodStatementShift: -20,
  bloodStatementCost: 8_000,
  bloodStatementMinEnforcers: 2,
  bloodStatementHeatGain: 8,
  bloodStatementLoyaltyGain: 4,
  washCooldownDays: 4,
  familyActionCooldownDays: 3,
};

export interface UnderworldAlignmentProfile {
  tier: UnderworldAlignmentTier;
  nameAr: string;
  nameEn: string;
  /** Additional (+) or discounted (-) underground broker tax (-0.08..+0.12) */
  brokerTaxDelta: number;
  /** Bonus (+) or penalty (-) to Direct Threat intimidation odds (-0.25..+0.35) */
  threatBonus: number;
  /** Discount on hiring combat enforcers (0..0.15) */
  combatHireDiscount: number;
  /** Multiplier on Mafia Council voting/political clout (0.90..1.25) */
  councilWeightMult: number;
  /** Unlocks exclusive VIP Cartel Bulk tenders in Phase 3 */
  vipContractsUnlocked: boolean;
  /** The Infamous naturally deters rival Power Vacuum extortion */
  detersRivalExtortion: boolean;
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
  const history: UnderworldRepEvent[] = Array.isArray(u.history)
    ? u.history
        .filter((e): e is UnderworldRepEvent => Boolean(e && typeof e === 'object' && typeof e.id === 'string'))
        .slice(0, 30)
    : [];
  return {
    score,
    history,
    washCooldownUntil: Math.max(1, Math.floor(Number(u.washCooldownUntil) || 1)),
    familyActionCooldownUntil: Math.max(1, Math.floor(Number(u.familyActionCooldownUntil) || 1)),
  };
}

export function getUnderworldAlignment(score: number): UnderworldAlignmentProfile {
  const s = Math.max(UNDERWORLD_REP_MIN, Math.min(UNDERWORLD_REP_MAX, Math.round(Number(score) || 0)));
  if (s <= -75) {
    return {
      tier: 'infamous',
      nameAr: 'سيئ الصيت (The Infamous)',
      nameEn: 'The Infamous',
      brokerTaxDelta: 0.12,
      threatBonus: 0.35,
      combatHireDiscount: 0.15,
      councilWeightMult: 0.9,
      vipContractsUnlocked: false,
      detersRivalExtortion: true,
    };
  }
  if (s <= -30) {
    return {
      tier: 'ruthless',
      nameAr: 'القاسي (The Ruthless)',
      nameEn: 'The Ruthless',
      brokerTaxDelta: 0.06,
      threatBonus: 0.18,
      combatHireDiscount: 0.08,
      councilWeightMult: 0.95,
      vipContractsUnlocked: false,
      detersRivalExtortion: false,
    };
  }
  if (s >= 75) {
    return {
      tier: 'revered',
      nameAr: 'المُهاب الموثوق (The Revered)',
      nameEn: 'The Revered',
      brokerTaxDelta: -0.08,
      threatBonus: -0.25,
      combatHireDiscount: 0,
      councilWeightMult: 1.25,
      vipContractsUnlocked: true,
      detersRivalExtortion: false,
    };
  }
  if (s >= 30) {
    return {
      tier: 'trusted',
      nameAr: 'الموثوق (The Trusted)',
      nameEn: 'The Trusted',
      brokerTaxDelta: -0.04,
      threatBonus: -0.15,
      combatHireDiscount: 0,
      councilWeightMult: 1.12,
      vipContractsUnlocked: false,
      detersRivalExtortion: false,
    };
  }
  return {
    tier: 'neutral',
    nameAr: 'محايد (Neutral)',
    nameEn: 'Neutral',
    brokerTaxDelta: 0,
    threatBonus: 0,
    combatHireDiscount: 0,
    councilWeightMult: 1.0,
    vipContractsUnlocked: false,
    detersRivalExtortion: false,
  };
}

export function getPlayerUnderworldAlignment(state: GameState): UnderworldAlignmentProfile {
  return getUnderworldAlignment(normalizeUnderworldRepState(state.underworldRep).score);
}

export function getFamilyAlignmentAffinity(archetype: RivalArchetype): {
  labelAr: string;
  labelEn: string;
  prefers: 'revered' | 'infamous' | 'neutral';
} {
  switch (archetype) {
    case 'whale':
    case 'ghost':
    case 'shark':
      return {
        labelAr: 'يفضّل الموثوقية (Revered)',
        labelEn: 'Favors Trusted / Revered',
        prefers: 'revered',
      };
    case 'enforcer':
    case 'snitch':
      return {
        labelAr: 'يخشى القسوة (Infamous)',
        labelEn: 'Respects Fear / Infamous',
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

  const ev: UnderworldRepEvent = {
    id: `urep_${state.day}_${cur.history.length + 1}_${nextScore}`,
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
  return Math.round(
    Math.max(
      UNDERWORLD_WASH_CONFIG.tributeMinCost,
      Math.min(
        UNDERWORLD_WASH_CONFIG.tributeMaxCost,
        Math.max(0, approxWealth) * UNDERWORLD_WASH_CONFIG.tributeWealthRate
      )
    ) / 100
  ) * 100;
}

/**
 * Reputation Washing / Steering:
 * - 'revered' (Underworld Tribute): funds syndicate favors to wash bad blood (+18 toward The Revered & +4 relations)
 * - 'infamous' (Blood Statement): armed show of force to project dread (-20 toward The Infamous, +4 loyalty, +8% Heat)
 */
export function washUnderworldReputation(
  state: GameState,
  direction: 'revered' | 'infamous'
): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending) {
    return state;
  }
  const cur = normalizeUnderworldRepState(state.underworldRep);
  if (state.day < (cur.washCooldownUntil ?? 1)) return state;

  if (direction === 'revered') {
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
      'توزيعات غسيل سمعة ومجاملات لعائلات المافيا',
      'Underworld Tribute & goodwill favors for Mafia families'
    );
    next = pushMafiaLog(
      next,
      'success',
      `غسيل سمعة المافيا: قدّمت توزيعات بقيمة $${cost.toLocaleString()} (+${UNDERWORLD_WASH_CONFIG.tributeShift} نحو The Revered و+${UNDERWORLD_WASH_CONFIG.tributeRelationBoost} علاقات).`,
      `Underworld Tribute: Distributed $${cost.toLocaleString()} in syndicate favors (+${UNDERWORLD_WASH_CONFIG.tributeShift} toward The Revered & +${UNDERWORLD_WASH_CONFIG.tributeRelationBoost} family relations).`
    );
    next = recordLedger(
      next,
      {
        category: 'empire',
        kind: 'underworld_tribute',
        cityId: state.cityId,
        cashDelta: -cost,
        titleAr: 'توزيعات غسيل سمعة المافيا (+Revered)',
        titleEn: 'Underworld Tribute (+Revered)',
        detailAr: `+${UNDERWORLD_WASH_CONFIG.tributeShift} سمعة نحو الموثوقية • +${UNDERWORLD_WASH_CONFIG.tributeRelationBoost} علاقات العائلات`,
        detailEn: `+${UNDERWORLD_WASH_CONFIG.tributeShift} toward The Revered • +${UNDERWORLD_WASH_CONFIG.tributeRelationBoost} family relations`,
        severity: 'positive',
      },
      { totalFinesAndBribes: cost }
    );
    return next;
  }

  // direction === 'infamous' (Blood Statement)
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
    `استعراض قوة دموي: فرضت الرهبة في الشارع (${UNDERWORLD_WASH_CONFIG.bloodStatementShift} نحو The Infamous، +${UNDERWORLD_WASH_CONFIG.bloodStatementLoyaltyGain} ولاء، +${UNDERWORLD_WASH_CONFIG.bloodStatementHeatGain}% Heat).`,
    `Blood Statement: Projected ruthless dread (${UNDERWORLD_WASH_CONFIG.bloodStatementShift} toward The Infamous, +${UNDERWORLD_WASH_CONFIG.bloodStatementLoyaltyGain} Loyalty, +${UNDERWORLD_WASH_CONFIG.bloodStatementHeatGain}% Heat).`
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
      titleAr: 'استعراض قوة دموي (+Infamous)',
      titleEn: 'Blood Statement (+Infamous)',
      detailAr: `${UNDERWORLD_WASH_CONFIG.bloodStatementShift} نحو The Infamous • +${UNDERWORLD_WASH_CONFIG.bloodStatementHeatGain}% Heat`,
      detailEn: `${UNDERWORLD_WASH_CONFIG.bloodStatementShift} toward The Infamous • +${UNDERWORLD_WASH_CONFIG.bloodStatementHeatGain}% Heat`,
      severity: 'warn',
    },
    { totalGangSpend: cost }
  );
  return next;
}

export function getFamilyGiftCost(rivalNetWorth: number): number {
  return Math.round(Math.max(5_000, Math.min(30_000, rivalNetWorth * 0.05)) / 100) * 100;
}

export function getFamilyExtortPayout(rivalNetWorth: number): number {
  return Math.round(Math.max(4_000, Math.min(35_000, rivalNetWorth * 0.06)) / 100) * 100;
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
    5,
    `هدية ولاء لعائلة ${target.nameAr}`,
    `Goodwill gift to ${target.nameEn}'s family`
  );
  next = pushMafiaLog(
    next,
    'success',
    `دبلوماسية المافيا: قدّمت هدية $${cost.toLocaleString()} لـ ${target.nameAr} (+18 علاقة و+5 نحو The Revered).`,
    `Mafia Diplomacy: Sent $${cost.toLocaleString()} gift to ${target.nameEn} (+18 Relation & +5 toward The Revered).`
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
      detailAr: '+18 علاقة • +5 نحو The Revered',
      detailEn: '+18 Relation • +5 toward The Revered',
      severity: 'positive',
    },
    { totalFinesAndBribes: cost }
  );
  return next;
}

export function executeFamilyExtort(state: GameState, rivalId: string): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending) {
    return state;
  }
  const cur = normalizeUnderworldRepState(state.underworldRep);
  if (state.day < (cur.familyActionCooldownUntil ?? 1)) return state;
  const normGang = normalizeGangState(state.gang);
  if (normGang.enforcers < 2) return state;
  const target = state.rivals.find((r) => r.id === rivalId);
  if (!target) return state;

  const payout = getFamilyExtortPayout(target.netWorth);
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
    -10,
    `فرض خاوة قسرية على عائلة ${target.nameAr}`,
    `Extorted tribute from ${target.nameEn}'s family`
  );
  next = pushMafiaLog(
    next,
    'warn',
    `ابتزاز عائلات: فرضت إتاوة قسرية +$${payout.toLocaleString()} على ${target.nameAr} (-25 علاقة، -10 نحو The Infamous، +6% Heat).`,
    `Family Extortion: Extracted +$${payout.toLocaleString()} from ${target.nameEn} (-25 Relation, -10 toward The Infamous, +6% Heat).`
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
      detailAr: `+$${payout.toLocaleString()} كاش قذر • -25 علاقة • -10 Infamous`,
      detailEn: `+$${payout.toLocaleString()} Dirty Cash • -25 Relation • -10 Infamous`,
      severity: 'warn',
    },
    { totalPassiveIncome: payout }
  );
  return next;
}
