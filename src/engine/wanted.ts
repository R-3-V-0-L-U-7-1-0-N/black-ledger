import { CITY_MAP } from '../data/cities';
import {
  CARGO_UPGRADES,
  COMBAT_RANKS,
  FRONT_UPGRADES,
  WEAPON_CATALOG,
  normalizeGangState,
} from '../data/upgrades';
import {
  BlackmailMode,
  CompromisedOfficial,
  GameState,
  LawAgencyId,
  LawPerkId,
  LeverageFile,
  LeverageTier,
  PagerMessage,
  WantedStars,
  WantedState,
} from './types';
import { nextRand } from './prng';
import { recordLedger } from './ledger';
import { getPlayerHeatFloor } from './heatOps';
import { getPlayerUnderworldAlignment, shiftUnderworldRep } from './underworld';

/**
 * Escalating Non-Linear Wanted Points Curve (0..2,500 WP):
 *   0★ -> 1★:   100 WP (+100)
 *   1★ -> 2★:   300 WP (+200)
 *   2★ -> 3★:   650 WP (+350)
 *   3★ -> 4★: 1,200 WP (+550)
 *   4★ -> 5★: 2,000 WP (+800)  |  Max Cap: 2,500 WP
 */
export const WANTED_MAX_POINTS = 2500;
/** Ghost Cap: While unidentified (never actually arrested), unlinked intel cannot exceed 1★ (299 WP). */
export const UNIDENTIFIED_WP_CAP = 299;
export const WANTED_STAR_THRESHOLDS: readonly number[] = [0, 100, 300, 650, 1200, 2000];

export const WANTED_CONFIG = {
  calmHeatThreshold: 20,
  coldCaseStartDays: 7,
  coldCaseBaseDailyDecay: 6,
  coldCaseLawyerMult: 2.0,
  aftermathPoliceFloor: 18,
  aftermathPoliceDays: 2,
  aftermathFbiFloor: 25,
  aftermathFbiDays: 3,
  godfatherWpShieldPct: 0.2,
  dossierWantedReduction: 220,
  scapegoatWantedReduction: 260,
  intelCooldownDays: 3,
  intelWiretapCooldownDays: 2,
  blackmailCooldownDays: 5,
  threatCooldownDays: 4,
  compromiseDurationDays: 15,
};

export interface LawPerkConfig {
  id: LawPerkId;
  cost: number;
  nameAr: string;
  nameEn: string;
  descAr: string;
  descEn: string;
}

export const LAW_PERKS: Record<LawPerkId, LawPerkConfig> = {
  wiretap: {
    id: 'wiretap',
    cost: 45_000,
    nameAr: 'شبكة تنصّت ومخبرون',
    nameEn: 'Wiretap & Informant Network',
    descAr: 'يفتح ملفات ابتزاز Tier 2–3 الثقيلة، يخفض كلفة جمع المعلومات -25%، ويقلّص الانتظار إلى يومين.',
    descEn: 'Unlocks Tier 2–3 Kompromat files, cuts intel cost -25%, and reduces gather cooldown to 2d.',
  },
  fixer: {
    id: 'fixer',
    cost: 75_000,
    nameAr: 'قناة تسريب ووسيط إعلامي',
    nameEn: 'Fixer & Media Leak Channel',
    descAr: '+20% نسبة نجاح الابتزاز ويخفض الشك المالي الناتج عن الضغط إلى النصف.',
    descEn: '+20% Blackmail success odds and halves Audit Suspicion from leveraging officials.',
  },
  iron_nerve: {
    id: 'iron_nerve',
    cost: 55_000,
    nameAr: 'سطوة الترهيب (Iron Nerve)',
    nameEn: 'Iron Nerve & Syndicate Clout',
    descAr: '+15% نجاح التهديد المباشر ويخفّف ارتداد الحرارة والمطلوبية عند الفشل بنسبة 35%.',
    descEn: '+15% Direct Threat odds and cuts Heat/WP backlash on failed threats by 35%.',
  },
};

export interface LawAgencyConfig {
  id: LawAgencyId;
  nameAr: string;
  nameEn: string;
  jurisdictionAr: string;
  jurisdictionEn: string;
  gatherCost: number;
  baseBlackmailChance: number;
  baseThreatChance: number;
  threatMaxChance: number;
  threatWpCut: number;
}

export const LAW_AGENCIES: LawAgencyConfig[] = [
  {
    id: 'local_pd',
    nameAr: 'الشرطة المحلية (Local PD)',
    nameEn: 'Local Police Dept.',
    jurisdictionAr: 'المداهمات المحلية ودوريات الشوارع (1★)',
    jurisdictionEn: 'Street patrols & local precinct raids (1★)',
    gatherCost: 8_000,
    baseBlackmailChance: 65,
    baseThreatChance: 58,
    threatMaxChance: 92,
    threatWpCut: 110,
  },
  {
    id: 'customs_dea',
    nameAr: 'الجمارك والـ DEA',
    nameEn: 'Customs & DEA',
    jurisdictionAr: 'المنافذ والحدود الدولية وتفتيش الشحنات (2★)',
    jurisdictionEn: 'Borders, ports & cargo inspections (2★)',
    gatherCost: 15_000,
    baseBlackmailChance: 58,
    baseThreatChance: 48,
    threatMaxChance: 88,
    threatWpCut: 150,
  },
  {
    id: 'fbi',
    nameAr: 'الشرطة الفيدرالية (FBI)',
    nameEn: 'FBI Federal Task Force',
    jurisdictionAr: 'مداهمات الـ FBI وقوائم مراقبة المطارات (3★–4★)',
    jurisdictionEn: 'Federal raids, indictments & watchlists (3★–4★)',
    gatherCost: 28_000,
    baseBlackmailChance: 46,
    baseThreatChance: 22,
    threatMaxChance: 65,
    threatWpCut: 220,
  },
  {
    id: 'interpol',
    nameAr: 'الإنتربول (Interpol)',
    nameEn: 'Interpol Red Notice',
    jurisdictionAr: 'الملاحقة العابرة للقارات والنشرات الحمراء (5★)',
    jurisdictionEn: 'Global Red Notice & cross-border manhunts (5★)',
    gatherCost: 42_000,
    baseBlackmailChance: 38,
    baseThreatChance: 15,
    threatMaxChance: 58,
    threatWpCut: 280,
  },
];

export const LAW_AGENCY_MAP: Record<LawAgencyId, LawAgencyConfig> = Object.fromEntries(
  LAW_AGENCIES.map((a) => [a.id, a])
) as Record<LawAgencyId, LawAgencyConfig>;

const LEVERAGE_LABELS: Record<LawAgencyId, Record<LeverageTier, { ar: string; en: string }>> = {
  local_pd: {
    1: { ar: 'تسجيل رشوة رقيب شرطة', en: 'Sergeant Kickback Recording' },
    2: { ar: 'ملف فساد نقيب مباحث', en: 'Detective Captain Slush File' },
    3: { ar: 'فضيحة قائد القطاع المحلي', en: 'Precinct Commander Scandal' },
  },
  customs_dea: {
    1: { ar: 'أوراق تلاعب مفتش جمارك', en: 'Customs Inspector Smuggling Logs' },
    2: { ar: 'حسابات سرية لمشرف الميناء', en: 'Port Supervisor Offshore Trail' },
    3: { ar: 'ملف قذر لمدير مكتب DEA', en: 'DEA Field Director Kompromat' },
  },
  fbi: {
    1: { ar: 'تجاوزات عميل فيدرالي', en: 'Federal Agent Misconduct File' },
    2: { ar: 'فضيحة مدّعٍ عام مساعد', en: 'Assistant Prosecutor Scandal' },
    3: { ar: 'ملف سري لرئيس الفرقة الفيدرالية', en: 'Task Force Chief Black Dossier' },
  },
  interpol: {
    1: { ar: 'تسريب ضابط ارتباط دولي', en: 'Liaison Officer Bribe Trail' },
    2: { ar: 'صفقة مشبوهة لقاضي تسليم', en: 'Extradition Judge Compromat' },
    3: { ar: 'وثائق فضيحة قيادي بالإنتربول', en: 'Interpol Executive Vault File' },
  },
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
    hasWiretapNetwork: false,
    hasMediaFixer: false,
    hasIronNerve: false,
    intelCooldownUntil: 1,
    blackmailCooldownUntil: 1,
    threatCooldownUntil: 1,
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

  const validAgencies = new Set<string>(['local_pd', 'customs_dea', 'fbi', 'interpol']);
  const leverageFiles: LeverageFile[] = [];
  if (Array.isArray(w.leverageFiles)) {
    for (const f of w.leverageFiles) {
      if (leverageFiles.length >= 12) break;
      if (!f || typeof f !== 'object' || typeof f.id !== 'string' || !f.id.trim()) continue;
      if (typeof f.agency !== 'string' || !validAgencies.has(f.agency)) continue;
      const tier: LeverageTier = f.tier === 3 ? 3 : f.tier === 2 ? 2 : 1;
      const ag = f.agency as LawAgencyId;
      const fallbackLbl = LEVERAGE_LABELS[ag][tier];
      leverageFiles.push({
        id: f.id.slice(0, 64),
        agency: ag,
        tier,
        acquiredDay: Math.max(1, Math.floor(Number(f.acquiredDay) || 1)),
        labelAr: typeof f.labelAr === 'string' && f.labelAr.trim() ? f.labelAr.slice(0, 120) : fallbackLbl.ar,
        labelEn: typeof f.labelEn === 'string' && f.labelEn.trim() ? f.labelEn.slice(0, 120) : fallbackLbl.en,
      });
    }
  }

  const compromisedOfficials: CompromisedOfficial[] = [];
  if (Array.isArray(w.compromisedOfficials)) {
    for (const c of w.compromisedOfficials) {
      if (compromisedOfficials.length >= 8) break;
      if (!c || typeof c !== 'object' || typeof c.agency !== 'string' || !validAgencies.has(c.agency)) continue;
      const rawStrength = Number(c.strength);
      const strength = Number.isFinite(rawStrength)
        ? Math.max(0.05, Math.min(0.55, Math.round(rawStrength * 100) / 100))
        : 0.35;
      const untilDay = Math.max(1, Math.floor(Number(c.untilDay) || 1));
      compromisedOfficials.push({
        agency: c.agency as LawAgencyId,
        untilDay,
        strength,
      });
    }
  }

  return {
    points: identified ? points : Math.min(UNIDENTIFIED_WP_CAP, points),
    identified,
    timesArrested,
    calmStreakDays,
    aftermathFloor,
    aftermathDaysLeft,
    leverageFiles,
    compromisedOfficials,
    hasWiretapNetwork: Boolean(w.hasWiretapNetwork),
    hasMediaFixer: Boolean(w.hasMediaFixer),
    hasIronNerve: Boolean(w.hasIronNerve),
    intelCooldownUntil: Math.max(1, Math.floor(Number(w.intelCooldownUntil) || 1)),
    blackmailCooldownUntil: Math.max(1, Math.floor(Number(w.blackmailCooldownUntil) || 1)),
    threatCooldownUntil: Math.max(1, Math.floor(Number(w.threatCooldownUntil) || 1)),
  };
}

export function getWantedStars(points: number): WantedStars {
  const p = Math.max(0, Number(points) || 0);
  if (p >= WANTED_STAR_THRESHOLDS[5]) return 5;
  if (p >= WANTED_STAR_THRESHOLDS[4]) return 4;
  if (p >= WANTED_STAR_THRESHOLDS[3]) return 3;
  if (p >= WANTED_STAR_THRESHOLDS[2]) return 2;
  if (p >= WANTED_STAR_THRESHOLDS[1]) return 1;
  return 0;
}

export interface WantedProgressInfo {
  stars: WantedStars;
  points: number;
  currentStarFloor: number;
  nextStarThreshold: number | null;
  wpToNextStar: number;
  starProgressPct: number;
}

export function getWantedProgress(points: number): WantedProgressInfo {
  const p = Math.max(0, Math.min(WANTED_MAX_POINTS, Math.round(Number(points) || 0)));
  const stars = getWantedStars(p);
  const currentStarFloor = WANTED_STAR_THRESHOLDS[stars];
  const nextStarThreshold = stars < 5 ? WANTED_STAR_THRESHOLDS[stars + 1] : null;
  const span = nextStarThreshold ? nextStarThreshold - currentStarFloor : WANTED_MAX_POINTS - currentStarFloor;
  const starProgressPct = Math.max(
    0,
    Math.min(100, Math.round(((p - currentStarFloor) / Math.max(1, span)) * 100))
  );
  return {
    stars,
    points: p,
    currentStarFloor,
    nextStarThreshold,
    wpToNextStar: nextStarThreshold ? Math.max(0, nextStarThreshold - p) : 0,
    starProgressPct,
  };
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

/** Returns active Compromised Official suppression (0..0.55) for a given law agency. */
export function getAgencySuppression(state: GameState, agency: LawAgencyId): number {
  const w = normalizeWantedState(state.wanted);
  let best = 0;
  for (const c of w.compromisedOfficials) {
    if (c.agency === agency && c.untilDay > state.day) {
      best = Math.max(best, Math.min(0.55, Math.max(0, Number(c.strength) || 0)));
    }
  }
  return best;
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

function pushLawLog(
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
      { id: `law-${state.day}-${nextSeq}`, day: state.day, type, textAr, textEn },
      ...state.pagerLog,
    ].slice(0, 60),
  };
}

function spendAnyCash(state: GameState, cost: number): GameState | null {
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

  return {
    ...state,
    dirtyCash,
    cleanCash,
    bank: { ...state.bank, checking },
  };
}

/** Strict 1:1 top-down local syndicate intimidation power (excludes remote garrisons & HQ-locked heavy guns). */
function estimateSyndicateThreatPower(state: GameState): number {
  const norm = normalizeGangState(state.gang);
  if (norm.enforcers <= 0) return 0;
  const city = CITY_MAP[state.cityId];
  const canUseHeavy =
    !city?.isInternational ||
    (CARGO_UPGRADES[state.cargoLevel]?.allowsHeavyWeaponTransit ?? false);

  let remoteGarrison = (state.assets || []).reduce(
    (sum, a) => (a.cityId !== state.cityId ? sum + Math.max(0, a.garrison || 0) : sum),
    0
  );
  const localCombat = { ...norm.combatUnits };
  for (const rId of ['soldiers', 'sicarios', 'militia', 'specops'] as const) {
    if (remoteGarrison <= 0) break;
    const take = Math.min(remoteGarrison, localCombat[rId] || 0);
    localCombat[rId] = Math.max(0, (localCombat[rId] || 0) - take);
    remoteGarrison -= take;
  }
  let localFighters = 0;
  let fighterPower = 0;
  for (const r of COMBAT_RANKS) {
    const cnt = localCombat[r.id] || 0;
    localFighters += cnt;
    fighterPower += cnt * r.baseFirepower;
  }
  if (localFighters <= 0) return 0;
  let weaponBonus = 0;
  let slotsLeft = localFighters;
  const weaponsDesc = [...WEAPON_CATALOG].sort((a, b) => b.firepower - a.firepower);
  for (const w of weaponsDesc) {
    if (slotsLeft <= 0) break;
    if (!w.portable && !canUseHeavy) continue;
    const stock = norm.arsenal?.[w.id];
    if (!stock || stock.qty <= 0 || (stock.condition ?? 100) <= 10) continue;
    const ammoSupported = Math.floor(stock.ammo / Math.max(1, w.ammoPerFight));
    const readyCount = Math.min(stock.qty, ammoSupported, slotsLeft);
    if (readyCount <= 0) continue;
    const condMult =
      stock.condition >= 75
        ? 1.0
        : stock.condition >= 40
        ? 0.65 + ((stock.condition - 40) / 35) * 0.35
        : 0.42;
    weaponBonus += readyCount * w.firepower * condMult * 0.45;
    slotsLeft -= readyCount;
  }
  return Math.round(fighterPower + weaponBonus);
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
    agency?: LawAgencyId;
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
  const agencySupp = opts?.agency ? getAgencySuppression(state, opts.agency) : 0;

  const effectiveDelta = Math.round(deltaIn * (1 - frontShield) * gfMult * (1 - agencySupp));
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

// ============================================================================
// PHASE 2: LAW ENFORCEMENT HUB — PERKS, KOMPROMAT INTEL, BLACKMAIL & THREATS
// ============================================================================

export function buyLawPerk(state: GameState, perkId: LawPerkId): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending) {
    return state;
  }
  const cfg = LAW_PERKS[perkId];
  if (!cfg) return state;
  const w = normalizeWantedState(state.wanted);
  if (
    (perkId === 'wiretap' && w.hasWiretapNetwork) ||
    (perkId === 'fixer' && w.hasMediaFixer) ||
    (perkId === 'iron_nerve' && w.hasIronNerve)
  ) {
    return state;
  }
  const paid = spendAnyCash(state, cfg.cost);
  if (!paid) return state;

  const nextWanted: WantedState = {
    ...w,
    ...(perkId === 'wiretap' ? { hasWiretapNetwork: true } : {}),
    ...(perkId === 'fixer' ? { hasMediaFixer: true } : {}),
    ...(perkId === 'iron_nerve' ? { hasIronNerve: true } : {}),
  };

  let next = pushLawLog(
    { ...paid, wanted: nextWanted },
    'success',
    `تم تفعيل أداة النفوذ القانوني: ${cfg.nameAr} (-$${cfg.cost.toLocaleString()}).`,
    `Unlocked Law Enforcement Perk: ${cfg.nameEn} (-$${cfg.cost.toLocaleString()}).`
  );
  next = recordLedger(
    next,
    {
      category: 'empire',
      kind: `law_perk_${perkId}`,
      cityId: state.cityId,
      cashDelta: -cfg.cost,
      titleAr: `تفعيل أداة قانونية: ${cfg.nameAr}`,
      titleEn: `Unlocked Law Perk: ${cfg.nameEn}`,
      detailAr: cfg.descAr,
      detailEn: cfg.descEn,
      severity: 'positive',
    },
    { totalFinesAndBribes: cfg.cost }
  );
  return next;
}

export function getGatherIntelCost(state: GameState, agency: LawAgencyId): number {
  const cfg = LAW_AGENCY_MAP[agency];
  if (!cfg) return 10_000;
  const w = normalizeWantedState(state.wanted);
  return Math.round(cfg.gatherCost * (w.hasWiretapNetwork ? 0.75 : 1.0));
}

export function gatherAgencyIntel(state: GameState, agency: LawAgencyId): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending) {
    return state;
  }
  const cfg = LAW_AGENCY_MAP[agency];
  if (!cfg) return state;
  const w = normalizeWantedState(state.wanted);
  if (state.day < (w.intelCooldownUntil ?? 1)) return state;
  if (w.leverageFiles.length >= 12) return state;

  const cost = getGatherIntelCost(state, agency);
  const paid = spendAnyCash(state, cost);
  if (!paid) return state;

  const r = nextRand(paid.prngState);
  const tier: LeverageTier = w.hasWiretapNetwork
    ? r.value < 0.45
      ? 3
      : 2
    : r.value < 0.2
    ? 2
    : 1;
  const lbl = LEVERAGE_LABELS[agency][tier];
  const file: LeverageFile = {
    id: `komp_${agency}_${state.day}_${r.nextState % 10000}`,
    agency,
    tier,
    acquiredDay: state.day,
    labelAr: lbl.ar,
    labelEn: lbl.en,
  };
  const cd = w.hasWiretapNetwork
    ? WANTED_CONFIG.intelWiretapCooldownDays
    : WANTED_CONFIG.intelCooldownDays;

  let next: GameState = {
    ...paid,
    prngState: r.nextState,
    wanted: {
      ...w,
      leverageFiles: [file, ...w.leverageFiles].slice(0, 12),
      intelCooldownUntil: state.day + cd,
    },
  };
  next = pushLawLog(
    next,
    'success',
    `استخبارات المافيا: حصلت على ملف ابتزاز Tier ${tier} ضد ${cfg.nameAr} (${lbl.ar}) مقابل $${cost.toLocaleString()}.`,
    `Syndicate Intel: Acquired Tier ${tier} Kompromat on ${cfg.nameEn} (${lbl.en}) for $${cost.toLocaleString()}.`
  );
  next = recordLedger(
    next,
    {
      category: 'empire',
      kind: 'law_gather_intel',
      cityId: state.cityId,
      cashDelta: -cost,
      titleAr: `جمع ملف ابتزاز T${tier}: ${cfg.nameAr}`,
      titleEn: `Gathered T${tier} Kompromat: ${cfg.nameEn}`,
      detailAr: lbl.ar,
      detailEn: lbl.en,
      severity: 'neutral',
    },
    { totalFinesAndBribes: cost }
  );
  return next;
}

export interface BlackmailPreview {
  successChancePct: number;
  wpReductionExpunge: number;
  wpReductionCompromise: number;
  heatReductionExpunge: number;
  compromiseStrengthPct: number;
  suspicionGain: number;
  failHeatGain: number;
  failWpGain: number;
  jurisdictionScalePct: number;
}

/**
 * Anti-Exploit Jurisdiction Rule:
 * Cheap Local PD Kompromat cannot shred Federal 3★–5★ FBI/Interpol dossiers at full strength.
 * - local_pd vs 3★+: 40% expunge power
 * - customs_dea vs 4★+: 65% expunge power
 * - fbi / interpol: 100% full institutional power across all stars
 */
export function getBlackmailJurisdictionMult(
  agency: LawAgencyId,
  stars: WantedStars
): number {
  if (agency === 'local_pd' && stars >= 3) return 0.4;
  if (agency === 'customs_dea' && stars >= 4) return 0.65;
  return 1.0;
}

export function getBlackmailPreview(
  state: GameState,
  file: LeverageFile,
  actorId: string = 'player'
): BlackmailPreview {
  const cfg = LAW_AGENCY_MAP[file.agency];
  const w = normalizeWantedState(state.wanted);
  const stars = getWantedStars(w.points);
  const isGodfather = state.council?.godfatherId === actorId;
  const rawOdds =
    (cfg?.baseBlackmailChance ?? 50) +
    (file.tier - 1) * 10 +
    (w.hasMediaFixer ? 20 : 0) +
    (isGodfather ? 15 : 0);
  const successChancePct = Math.max(25, Math.min(95, Math.round(rawOdds)));
  const baseWpCut = file.tier === 3 ? 420 : file.tier === 2 ? 280 : 160;
  const jurisMult = getBlackmailJurisdictionMult(file.agency, stars);
  const wpReductionExpunge = Math.round(baseWpCut * jurisMult);
  const compromiseStrengthPct = file.tier === 3 ? 55 : file.tier === 2 ? 45 : 35;

  return {
    successChancePct,
    wpReductionExpunge,
    wpReductionCompromise: 85,
    heatReductionExpunge: 10,
    compromiseStrengthPct,
    suspicionGain: w.hasMediaFixer ? 3 : 6,
    failHeatGain: 18,
    failWpGain: 110,
    jurisdictionScalePct: Math.round(jurisMult * 100),
  };
}

export function executeBlackmailOfficial(
  state: GameState,
  fileId: string,
  mode: BlackmailMode,
  actorId: string = 'player'
): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending) {
    return state;
  }
  const w = normalizeWantedState(state.wanted);
  if (state.day < (w.blackmailCooldownUntil ?? 1)) return state;
  const file = w.leverageFiles.find((f) => f.id === fileId);
  if (!file) return state;
  const heatFloor = getPlayerHeatFloor(state, actorId);
  if (mode === 'expunge' && w.points <= 0 && state.heat <= Math.max(5, heatFloor)) return state;

  const cfg = LAW_AGENCY_MAP[file.agency];
  const preview = getBlackmailPreview(state, file, actorId);
  const remainingFiles = w.leverageFiles.filter((f) => f.id !== fileId);
  const r = nextRand(state.prngState);
  const succeeded = r.value * 100 <= preview.successChancePct;

  let next: GameState = {
    ...state,
    prngState: r.nextState,
    wanted: {
      ...w,
      leverageFiles: remainingFiles,
      blackmailCooldownUntil: state.day + WANTED_CONFIG.blackmailCooldownDays,
    },
  };

  if (succeeded) {
    const nextSusp = Math.min(100, Math.round((next.suspicion + preview.suspicionGain) * 10) / 10);
    if (mode === 'expunge') {
      const nextHeat = Math.max(
        heatFloor,
        Math.round((next.heat - preview.heatReductionExpunge) * 10) / 10
      );
      const actualHeatDrop = Math.max(0, Math.round((state.heat - nextHeat) * 10) / 10);
      next = { ...next, heat: nextHeat, suspicion: nextSusp };
      next = reduceWantedPoints(next, preview.wpReductionExpunge);
      next = shiftUnderworldRep(
        next,
        -45,
        `ابتزاز مسؤول في ${cfg.nameAr} لشطب ملفاتك`,
        `Blackmailed ${cfg.nameEn} official to expunge files`
      );
      next = pushLawLog(
        next,
        'success',
        `ابتزاز ناجح ضد ${cfg.nameAr}! تم شطب -${preview.wpReductionExpunge} WP${actualHeatDrop > 0 ? ` وخفض -${actualHeatDrop}% Heat` : ''}.`,
        `Blackmail succeeded against ${cfg.nameEn}! Expunged -${preview.wpReductionExpunge} WP${actualHeatDrop > 0 ? ` & -${actualHeatDrop}% Heat` : ''}.`
      );
      next = recordLedger(next, {
        category: 'empire',
        kind: 'law_blackmail_expunge',
        cityId: state.cityId,
        ...(actualHeatDrop > 0 ? { heatDelta: -actualHeatDrop } : {}),
        suspicionDelta: preview.suspicionGain,
        titleAr: `ابتزاز ناجح: شطب ملف (${cfg.nameAr})`,
        titleEn: `Blackmail Success: File Expunged (${cfg.nameEn})`,
        detailAr: `-${preview.wpReductionExpunge} WP${actualHeatDrop > 0 ? ` • -${actualHeatDrop}% Heat` : ''} • +${preview.suspicionGain}% شك`,
        detailEn: `-${preview.wpReductionExpunge} WP${actualHeatDrop > 0 ? ` • -${actualHeatDrop}% Heat` : ''} • +${preview.suspicionGain}% Suspicion`,
        severity: 'positive',
      });
    } else {
      const strength = preview.compromiseStrengthPct / 100;
      const untilDay = state.day + WANTED_CONFIG.compromiseDurationDays;
      const filteredComp = normalizeWantedState(next.wanted).compromisedOfficials.filter(
        (c) => c.agency !== file.agency
      );
      next = {
        ...next,
        suspicion: nextSusp,
        wanted: {
          ...normalizeWantedState(next.wanted),
          compromisedOfficials: [
            { agency: file.agency, untilDay, strength },
            ...filteredComp,
          ].slice(0, 8),
        },
      };
      next = reduceWantedPoints(next, preview.wpReductionCompromise);
      next = shiftUnderworldRep(
        next,
        -35,
        `تجنيد مسؤول مُبتَز داخل ${cfg.nameAr}`,
        `Compromised official inside ${cfg.nameEn}`
      );
      next = pushLawLog(
        next,
        'success',
        `اختراق مؤسسي! أصبح لديك مسؤول مُبتَز داخل ${cfg.nameAr} لمدة ${WANTED_CONFIG.compromiseDurationDays} يومًا (-${preview.compromiseStrengthPct}% ضغط وجمارك/مداهمات).`,
        `Institutional Mole! Compromised a ${cfg.nameEn} official for ${WANTED_CONFIG.compromiseDurationDays}d (-${preview.compromiseStrengthPct}% agency pressure).`
      );
      next = recordLedger(next, {
        category: 'empire',
        kind: 'law_blackmail_compromise',
        cityId: state.cityId,
        suspicionDelta: preview.suspicionGain,
        titleAr: `مسؤول مُخترَق داخل ${cfg.nameAr}`,
        titleEn: `Compromised Official (${cfg.nameEn})`,
        detailAr: `كبت ضغط الجهة -${preview.compromiseStrengthPct}% لمدة ${WANTED_CONFIG.compromiseDurationDays} يومًا`,
        detailEn: `-${preview.compromiseStrengthPct}% agency pressure for ${WANTED_CONFIG.compromiseDurationDays}d`,
        severity: 'positive',
      });
    }
    return next;
  }

  // Failed Blackmail Backfire
  const failSusp = w.hasMediaFixer ? 4 : 8;
  const nextHeat = Math.min(100, Math.round((next.heat + preview.failHeatGain) * 10) / 10);
  next = {
    ...next,
    heat: nextHeat,
    suspicion: Math.min(100, Math.round((next.suspicion + failSusp) * 10) / 10),
  };
  next = addWantedPoints(next, preview.failWpGain, {
    identifyOnAdd: file.agency === 'fbi' || file.agency === 'interpol',
    frontCoverApplies: false,
    actorId,
  });
  next = pushLawLog(
    next,
    'danger',
    `فشل الابتزاز وانكشف الملف! ${cfg.nameAr} فتحت تحقيقًا مضادًا (+${preview.failHeatGain}% Heat و+${preview.failWpGain} WP).`,
    `Blackmail backfired! ${cfg.nameEn} opened a counter-investigation (+${preview.failHeatGain}% Heat & +${preview.failWpGain} WP).`
  );
  next = recordLedger(next, {
    category: 'empire',
    kind: 'law_blackmail_fail',
    cityId: state.cityId,
    heatDelta: nextHeat - state.heat,
    suspicionDelta: failSusp,
    titleAr: `فشل ابتزاز مسؤول (${cfg.nameAr})`,
    titleEn: `Blackmail Backfire (${cfg.nameEn})`,
    detailAr: `+${preview.failHeatGain}% Heat • +${preview.failWpGain} WP`,
    detailEn: `+${preview.failHeatGain}% Heat • +${preview.failWpGain} WP`,
    severity: 'danger',
  });
  return next;
}

export interface DirectThreatPreview {
  eligible: boolean;
  successChancePct: number;
  wpReduction: number;
  heatGainOnSuccess: number;
  failHeatGain: number;
  failWpGain: number;
  enforcersCount: number;
  threatPower: number;
}

export function getDirectThreatPreview(
  state: GameState,
  agency: LawAgencyId
): DirectThreatPreview {
  const cfg = LAW_AGENCY_MAP[agency];
  const w = normalizeWantedState(state.wanted);
  const normGang = normalizeGangState(state.gang);
  const uw = getPlayerUnderworldAlignment(state);
  const threatPower = estimateSyndicateThreatPower(state);
  const powerBonus = Math.min(22, Math.round(threatPower / 35));
  const uwBonus = Math.round(uw.threatBonus * 100);
  const perkBonus = w.hasIronNerve ? 15 : 0;

  const rawOdds = (cfg?.baseThreatChance ?? 40) + uwBonus + powerBonus + perkBonus;
  const successChancePct = Math.max(
    10,
    Math.min(cfg?.threatMaxChance ?? 90, Math.round(rawOdds))
  );
  const backlashMult = w.hasIronNerve ? 0.65 : 1.0;

  const layingLow = (state.heatOps?.layingLowDaysLeft ?? 0) > 0;
  return {
    eligible:
      normGang.enforcers >= 1 &&
      state.day >= (w.threatCooldownUntil ?? 1) &&
      !layingLow &&
      !state.gameOver &&
      !state.activeRaid &&
      !state.activeTrial &&
      !state.council?.electionPending,
    successChancePct,
    wpReduction: cfg?.threatWpCut ?? 90,
    // P2-07 Anti-Spam: Unprovoked threats at 0 WP draw double street Heat (+8%) & longer cooldown (7d)
    heatGainOnSuccess: w.points <= 0 ? 8 : 4,
    failHeatGain: Math.round(28 * backlashMult),
    failWpGain: Math.round(180 * backlashMult),
    enforcersCount: normGang.enforcers,
    threatPower,
  };
}

export function executeDirectThreat(
  state: GameState,
  agency: LawAgencyId,
  actorId: string = 'player'
): GameState {
  const preview = getDirectThreatPreview(state, agency);
  if (!preview.eligible) return state;
  const cfg = LAW_AGENCY_MAP[agency];
  const w = normalizeWantedState(state.wanted);
  const r = nextRand(state.prngState);
  const succeeded = r.value * 100 <= preview.successChancePct;

  let next: GameState = {
    ...state,
    prngState: r.nextState,
    wanted: {
      ...w,
      threatCooldownUntil:
        state.day + (w.points <= 0 ? WANTED_CONFIG.threatCooldownDays + 3 : WANTED_CONFIG.threatCooldownDays),
    },
  };

  if (succeeded) {
    const nextHeat = Math.min(100, Math.round((next.heat + preview.heatGainOnSuccess) * 10) / 10);
    next = {
      ...next,
      heat: nextHeat,
      ...(agency === 'local_pd'
        ? {
            policeRaidImmunityUntilDay: Math.max(
              next.policeRaidImmunityUntilDay ?? 0,
              state.day + 2
            ),
          }
        : {}),
    };
    next = reduceWantedPoints(next, preview.wpReduction);
    next = shiftUnderworldRep(
      next,
      -95,
      `ترهيب وتهديد مباشر لمسؤول في ${cfg.nameAr}`,
      `Intimidated ${cfg.nameEn} official via direct threat`
    );
    next = pushLawLog(
      next,
      'success',
      `رضخ المسؤول للتهديد! ${cfg.nameAr} تراجعت وأسقطت -${preview.wpReduction} WP (سمعتك تميل نحو The Infamous).`,
      `Threat worked! ${cfg.nameEn} backed down (-${preview.wpReduction} WP; standing shifted toward The Infamous).`
    );
    next = recordLedger(next, {
      category: 'gang',
      kind: 'law_threat_success',
      cityId: state.cityId,
      heatDelta: nextHeat - state.heat,
      titleAr: `تهديد ناجح ضد ${cfg.nameAr}`,
      titleEn: `Direct Threat Succeeded (${cfg.nameEn})`,
      detailAr: `-${preview.wpReduction} WP • +${preview.heatGainOnSuccess}% Heat • -95 Infamy UP`,
      detailEn: `-${preview.wpReduction} WP • +${preview.heatGainOnSuccess}% Heat • -95 Infamy UP`,
      severity: 'warn',
    });
    return next;
  }

  // Threat Failed -> Severe Institutional Backlash
  const nextHeat = Math.min(100, Math.round((next.heat + preview.failHeatGain) * 10) / 10);
  next = { ...next, heat: nextHeat };
  next = addWantedPoints(next, preview.failWpGain, {
    identifyOnAdd: agency === 'fbi' || agency === 'interpol',
    frontCoverApplies: false,
    actorId,
  });
  next = shiftUnderworldRep(
    next,
    -45,
    `تهديد فاشل ضد ${cfg.nameAr}`,
    `Failed threat against ${cfg.nameEn}`
  );
  next = pushLawLog(
    next,
    'danger',
    `ارتداد عنيف! رفضت ${cfg.nameAr} التهديد وصعّدت المطاردة (+${preview.failHeatGain}% Heat و+${preview.failWpGain} WP)!`,
    `Severe Backlash! ${cfg.nameEn} defied your threat and escalated (+${preview.failHeatGain}% Heat & +${preview.failWpGain} WP)!`
  );
  next = recordLedger(next, {
    category: 'gang',
    kind: 'law_threat_fail',
    cityId: state.cityId,
    heatDelta: nextHeat - state.heat,
    titleAr: `فشل تهديد ${cfg.nameAr} (ارتداد أمني)`,
    titleEn: `Threat Backlash (${cfg.nameEn})`,
    detailAr: `+${preview.failHeatGain}% Heat • +${preview.failWpGain} WP`,
    detailEn: `+${preview.failHeatGain}% Heat • +${preview.failWpGain} WP`,
    severity: 'danger',
  });
  return next;
}
