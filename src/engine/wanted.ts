import { FRONT_UPGRADES } from '../data/upgrades';
import {
  CompromisedOfficial,
  GameState,
  LawAgencyId,
  LeverageFile,
  WantedStars,
  WantedState,
} from './types';

export const WANTED_MAX_POINTS = 1000;
/** Ghost Cap: While unidentified (never actually arrested), unlinked intel cannot exceed 1★ (199 WP). */
export const UNIDENTIFIED_WP_CAP = 199;
export const WANTED_STAR_THRESHOLDS: readonly number[] = [0, 100, 250, 450, 650, 850];

export const WANTED_CONFIG = {
  calmHeatThreshold: 20,
  coldCaseStartDays: 7,
  coldCaseBaseDailyDecay: 3,
  coldCaseLawyerMult: 2.0,
  aftermathPoliceFloor: 18,
  aftermathPoliceDays: 2,
  aftermathFbiFloor: 25,
  aftermathFbiDays: 3,
  godfatherWpShieldPct: 0.2,
  dossierWantedReduction: 160,
  scapegoatWantedReduction: 180,
};

export function createInitialWanted(): WantedState {
  return {
    points: 0,
    identified: false,
    timesArrested: 0,
    calmStreakDays: 0,
    aftermathFloor: 0,
    aftermathDaysLeft: 0,
    leverageFiles: [],
    compromisedOfficials: [],
  };
}

export function normalizeWantedState(w?: Partial<WantedState> | null): WantedState {
  if (!w || typeof w !== 'object') return createInitialWanted();
  const rawPoints = Number(w.points);
  const points = Number.isFinite(rawPoints)
    ? Math.max(0, Math.min(WANTED_MAX_POINTS, Math.round(rawPoints)))
    : 0;
  const timesArrested = Math.max(0, Math.floor(Number(w.timesArrested) || 0));
  const identified = Boolean(w.identified) || timesArrested > 0;
  const calmStreakDays = Math.max(0, Math.floor(Number(w.calmStreakDays) || 0));
  const aftermathDaysLeft = Math.max(0, Math.floor(Number(w.aftermathDaysLeft) || 0));
  const aftermathFloor =
    aftermathDaysLeft > 0
      ? Math.max(0, Math.min(40, Math.round(Number(w.aftermathFloor) || 0)))
      : 0;

  const leverageFiles: LeverageFile[] = Array.isArray(w.leverageFiles)
    ? w.leverageFiles
        .filter((f): f is LeverageFile => Boolean(f && typeof f === 'object' && typeof f.id === 'string'))
        .slice(0, 12)
    : [];

  const compromisedOfficials: CompromisedOfficial[] = Array.isArray(w.compromisedOfficials)
    ? w.compromisedOfficials
        .filter((c): c is CompromisedOfficial => Boolean(c && typeof c === 'object' && typeof c.agency === 'string'))
        .slice(0, 8)
    : [];

  return {
    points: identified ? points : Math.min(UNIDENTIFIED_WP_CAP, points),
    identified,
    timesArrested,
    calmStreakDays,
    aftermathFloor,
    aftermathDaysLeft,
    leverageFiles,
    compromisedOfficials,
  };
}

export function getWantedStars(points: number): WantedStars {
  const p = Math.max(0, Number(points) || 0);
  if (p >= 850) return 5;
  if (p >= 650) return 4;
  if (p >= 450) return 3;
  if (p >= 250) return 2;
  if (p >= 100) return 1;
  return 0;
}

export function getPlayerWantedStars(state: GameState): WantedStars {
  return getWantedStars(normalizeWantedState(state.wanted).points);
}

export function getWantedAgencyLabel(stars: WantedStars): {
  agencyId: LawAgencyId | 'none';
  nameAr: string;
  nameEn: string;
} {
  switch (stars) {
    case 5:
      return { agencyId: 'interpol', nameAr: 'الإنتربول (نشرة حمراء)', nameEn: 'Interpol Red Notice' };
    case 4:
      return { agencyId: 'fbi', nameAr: 'فرقة الـ FBI والنيابة الفيدرالية', nameEn: 'Federal Task Force' };
    case 3:
      return { agencyId: 'fbi', nameAr: 'الشرطة الفيدرالية (FBI)', nameEn: 'FBI Regional' };
    case 2:
      return { agencyId: 'customs_dea', nameAr: 'الجمارك ومكافحة المخدرات (DEA)', nameEn: 'Customs & DEA' };
    case 1:
      return { agencyId: 'local_pd', nameAr: 'الشرطة المحلية', nameEn: 'Local Precinct' };
    default:
      return { agencyId: 'none', nameAr: 'ملف نظيف (شبح)', nameEn: 'Clean File (Ghost)' };
  }
}

/** Wanted Level amplifies tactical Heat sensitivity (+12% per star) instead of imposing an eternal Heat floor. */
export function getWantedHeatSensitivity(stars: WantedStars): number {
  return Number((1 + stars * 0.12).toFixed(2));
}

/** Institutional border scrutiny at 2★–5★ (+5%..+20% customs risk). */
export function getWantedCustomsBonus(stars: WantedStars): number {
  if (stars < 2) return 0;
  return Number(((stars - 1) * 0.05).toFixed(2));
}

/** Airport Watchlist activates at 3★+ Wanted unless bypassed with a Fake Passport. */
export function isWantedNoFlyActive(state: GameState): boolean {
  const stars = getPlayerWantedStars(state);
  return stars >= 3 && !state.gang.hasFakePassport;
}

export function addWantedPoints(
  state: GameState,
  rawDelta: number,
  opts?: {
    identifyOnAdd?: boolean;
    countArrest?: boolean;
    frontCoverApplies?: boolean;
    godfatherApplies?: boolean;
    actorId?: string;
  }
): GameState {
  const w = normalizeWantedState(state.wanted);
  const deltaIn = Math.max(0, Number(rawDelta) || 0);
  if (deltaIn <= 0 && !opts?.identifyOnAdd && !opts?.countArrest) return state;

  const frontLv = Math.max(0, Math.min(FRONT_UPGRADES.length - 1, Math.floor(state.frontLevel || 0)));
  const frontShield = opts?.frontCoverApplies === false ? 0 : (FRONT_UPGRADES[frontLv]?.wantedShieldPct ?? 0);
  const isGodfather =
    Boolean(opts?.godfatherApplies) &&
    state.council?.godfatherId === (opts?.actorId ?? 'player');
  const gfMult = isGodfather ? 1 - WANTED_CONFIG.godfatherWpShieldPct : 1;

  const effectiveDelta = Math.round(deltaIn * (1 - frontShield) * gfMult);
  const nextIdentified = w.identified || Boolean(opts?.identifyOnAdd) || Boolean(opts?.countArrest);
  const nextArrests = w.timesArrested + (opts?.countArrest ? 1 : 0);
  const rawNext = Math.min(WANTED_MAX_POINTS, w.points + effectiveDelta);
  const clampedPoints = nextIdentified ? rawNext : Math.min(UNIDENTIFIED_WP_CAP, rawNext);

  return {
    ...state,
    wanted: {
      ...w,
      points: clampedPoints,
      identified: nextIdentified,
      timesArrested: nextArrests,
      calmStreakDays: effectiveDelta > 0 ? 0 : w.calmStreakDays,
    },
  };
}

export function reduceWantedPoints(state: GameState, amount: number): GameState {
  const w = normalizeWantedState(state.wanted);
  const cut = Math.max(0, Math.round(Number(amount) || 0));
  if (cut <= 0 || w.points <= 0) return state;
  return {
    ...state,
    wanted: {
      ...w,
      points: Math.max(0, w.points - cut),
    },
  };
}

/** Temporary tactical aftermath floor right after an armed firefight (clears naturally in 2-3 days). */
export function applyPostFirefightAftermath(
  state: GameState,
  agency: 'police' | 'fbi'
): GameState {
  const w = normalizeWantedState(state.wanted);
  const floor =
    agency === 'fbi' ? WANTED_CONFIG.aftermathFbiFloor : WANTED_CONFIG.aftermathPoliceFloor;
  const days =
    agency === 'fbi' ? WANTED_CONFIG.aftermathFbiDays : WANTED_CONFIG.aftermathPoliceDays;
  return {
    ...state,
    wanted: {
      ...w,
      aftermathFloor: Math.max(w.aftermathFloor, floor),
      aftermathDaysLeft: Math.max(w.aftermathDaysLeft, days),
      calmStreakDays: 0,
    },
  };
}

export function processDailyWantedTick(
  state: GameState,
  opts: { layingLow: boolean; pacingMult: number }
): GameState {
  const w = normalizeWantedState(state.wanted);

  // 1. Decay temporary Post-Firefight Aftermath floor (2x faster while Go Dark in Safe House)
  let nextAftermathDays = w.aftermathDaysLeft;
  let nextAftermathFloor = w.aftermathFloor;
  if (nextAftermathDays > 0) {
    const step = opts.layingLow ? 2 : 1;
    nextAftermathDays = Math.max(0, nextAftermathDays - step);
    if (nextAftermathDays <= 0) {
      nextAftermathFloor = 0;
    } else {
      nextAftermathFloor = Math.max(10, Math.round(nextAftermathFloor * 0.7));
    }
  }

  // 2. Cold-Case Decay: keeping Heat <= 20% for 7+ days slowly cools institutional Wanted Points
  // Syndicate Lawyer doubles Cold-Case Decay speed
  const isCalmToday = state.heat <= WANTED_CONFIG.calmHeatThreshold;
  const nextCalmStreak = isCalmToday ? w.calmStreakDays + 1 : 0;
  let nextPoints = w.points;
  if (nextCalmStreak >= WANTED_CONFIG.coldCaseStartDays && nextPoints > 0) {
    const lawyerMult = state.gang.hasLawyer ? WANTED_CONFIG.coldCaseLawyerMult : 1.0;
    const dailyDecay = Math.max(
      1,
      Math.round(WANTED_CONFIG.coldCaseBaseDailyDecay * lawyerMult * (opts.pacingMult || 1.0))
    );
    nextPoints = Math.max(0, nextPoints - dailyDecay);
  }

  // 3. Prune expired compromised officials
  const activeCompromised = w.compromisedOfficials.filter((c) => c.untilDay > state.day);

  return {
    ...state,
    wanted: {
      ...w,
      points: nextPoints,
      calmStreakDays: nextCalmStreak,
      aftermathFloor: nextAftermathFloor,
      aftermathDaysLeft: nextAftermathDays,
      compromisedOfficials: activeCompromised,
    },
  };
}
