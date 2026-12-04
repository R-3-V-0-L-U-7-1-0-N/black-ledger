import {
  GameState,
  UnderworldAlignmentTier,
  UnderworldRepEvent,
  UnderworldRepState,
} from './types';

export const UNDERWORLD_REP_MIN = -100;
export const UNDERWORLD_REP_MAX = 100;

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
  return { score, history };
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
      score: nextScore,
      history: [ev, ...cur.history].slice(0, 30),
    },
  };
}
