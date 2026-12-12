import { CITY_MAP } from '../data/cities';
import {
  AVATAR_MAP,
  FRAME_MAP,
  PROFILE_ACHIEVEMENTS,
  TITLE_MAP,
  isCosmeticUnlocked,
} from '../data/profileCatalog';
import { getNetWorth } from '../engine/market';
import { getReputationEffects } from '../engine/reputation';
import { DifficultyLevel, DurationMode, GameMode, GameState } from '../engine/types';

export const PROFILE_STORAGE_KEY = 'black_ledger_profile_v1';
export const PROFILE_SCHEMA_VERSION = 1;
export const USERNAME_CHANGE_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000;

export type AccountMode = 'guest' | 'linked';
export type AuthProvider = 'none' | 'google' | 'email';

export interface AchievementUnlockRecord {
  unlockedAt: number;
  runDay: number;
}

export interface LifetimeCareerStats {
  runsPlayed: number;
  runsWon: number;
  pureIronmanRuns: number;
  peakNetWorth: number;
  peakNetWorthCityId: string;
  longestDaysSurvived: number;
  highestRank: number;
  godfatherWins: number;
  careerXp: number;
}

export interface HallOfFameEntry {
  id: string;
  characterName: string;
  day: number;
  netWorth: number;
  rank: number;
  difficulty: DifficultyLevel;
  durationMode: DurationMode;
  gameMode: GameMode;
  victory: boolean;
  pureIronman: boolean;
  cityId: string;
  recordedAt: number;
}

export interface ProfilePreferences {
  autoResumeLastRun: boolean;
}

export interface PlayerProfileState {
  schemaVersion: number;
  profileId: string;
  guestTag: string;
  accountMode: AccountMode;
  authProvider: AuthProvider;
  /** Globally unique handle (@username), reserved exclusively for linked accounts. */
  username: string | null;
  usernameChangedAt: number | null;
  /** Free customizable Dealer / Drug Lord display name (AR or EN, 2-24 chars). */
  characterName: string;
  avatarId: string;
  titleId: string;
  frameId: string;
  /** Server-authoritative IAP SKUs cached locally for offline play. */
  entitlements: string[];
  unlockedAchievements: Record<string, AchievementUnlockRecord>;
  career: LifetimeCareerStats;
  hallOfFame: HallOfFameEntry[];
  recordedRunSignatures: string[];
  preferences: ProfilePreferences;
  createdAt: number;
  updatedAt: number;
  syncVersion: number;
}

export interface UsernameValidationResult {
  valid: boolean;
  normalized: string;
  reasonAr: string;
  reasonEn: string;
}

const RESERVED_USERNAMES = new Set([
  'admin',
  'administrator',
  'mod',
  'moderator',
  'support',
  'staff',
  'official',
  'revolution',
  'revolutiongames',
  'blackledger',
  'black_ledger',
  'system',
  'guest',
  'root',
  'developer',
  'dev',
  'owner',
  'godfather_official',
  'help',
  'security',
]);

function generateRandomCode(len: number): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < len; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function createDefaultProfile(now: number = Date.now()): PlayerProfileState {
  const suffix = String(Math.floor(10000 + Math.random() * 89999));
  return {
    schemaVersion: PROFILE_SCHEMA_VERSION,
    profileId: `BL-${generateRandomCode(4)}-${generateRandomCode(1)}`,
    guestTag: `guest_${suffix}`,
    accountMode: 'guest',
    authProvider: 'none',
    username: null,
    usernameChangedAt: null,
    characterName: 'The Boss',
    avatarId: 'noir_fedora',
    titleId: 'street_dealer',
    frameId: 'obsidian_matte',
    entitlements: [],
    unlockedAchievements: {},
    career: {
      runsPlayed: 0,
      runsWon: 0,
      pureIronmanRuns: 0,
      peakNetWorth: 0,
      peakNetWorthCityId: 'bronx',
      longestDaysSurvived: 1,
      highestRank: 1,
      godfatherWins: 0,
      careerXp: 0,
    },
    hallOfFame: [],
    recordedRunSignatures: [],
    preferences: {
      autoResumeLastRun: false,
    },
    createdAt: now,
    updatedAt: now,
    syncVersion: 1,
  };
}

export function sanitizeCharacterName(raw: string): string {
  const printable = Array.from(raw)
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 32 && code !== 127;
    })
    .join('');
  const cleaned = printable
    .replace(/[<>"'`\\/]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);
  return cleaned.length >= 2 ? cleaned : 'The Boss';
}

export function validateUsername(raw: string): UsernameValidationResult {
  const trimmed = raw.trim().replace(/^@+/, '');
  const normalized = trimmed.toLowerCase();

  if (normalized.length < 3) {
    return {
      valid: false,
      normalized,
      reasonAr: 'يجب أن يكون المعرّف 3 أحرف على الأقل.',
      reasonEn: 'Username must be at least 3 characters.',
    };
  }
  if (normalized.length > 20) {
    return {
      valid: false,
      normalized,
      reasonAr: 'الحد الأقصى للمعرّف 20 حرفًا.',
      reasonEn: 'Username cannot exceed 20 characters.',
    };
  }
  if (!/^[a-z0-9_]+$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      reasonAr: 'يُسمح فقط بالأحرف الإنجليزية (a-z) والأرقام (0-9) والشرطة السفلية (_).',
      reasonEn: 'Only lowercase English letters (a-z), numbers (0-9), and underscores (_) allowed.',
    };
  }
  if (normalized.startsWith('_') || normalized.endsWith('_') || normalized.includes('__')) {
    return {
      valid: false,
      normalized,
      reasonAr: 'لا يمكن أن يبدأ المعرّف أو ينتهي بشرطة سفلية أو يحتوي على __ متتالية.',
      reasonEn: 'Cannot start/end with underscore or contain consecutive underscores.',
    };
  }
  if (RESERVED_USERNAMES.has(normalized) || normalized.startsWith('guest_')) {
    return {
      valid: false,
      normalized,
      reasonAr: 'هذا المعرّف محجوز للنظام — اختر اسمًا آخر.',
      reasonEn: 'This username is reserved — please choose another handle.',
    };
  }
  return {
    valid: true,
    normalized,
    reasonAr: 'معرّف صالح وجاهز للحجز.',
    reasonEn: 'Valid unique handle format.',
  };
}

export function computeCareerLevel(xp: number): {
  level: number;
  currentLevelXp: number;
  nextLevelXp: number;
  progressPct: number;
} {
  const safeXp = Math.max(0, Math.floor(Number.isFinite(xp) ? xp : 0));
  const XP_PER_LEVEL = 500;
  const level = Math.floor(safeXp / XP_PER_LEVEL) + 1;
  const currentLevelXp = safeXp % XP_PER_LEVEL;
  return {
    level,
    currentLevelXp,
    nextLevelXp: XP_PER_LEVEL,
    progressPct: Math.min(100, Math.round((currentLevelXp / XP_PER_LEVEL) * 100)),
  };
}

export function getDisplayHandle(profile: PlayerProfileState): string {
  return profile.accountMode === 'linked' && profile.username
    ? `@${profile.username}`
    : `@${profile.guestTag}`;
}

export function getMultiplayerDefaultName(profile: PlayerProfileState): string {
  if (profile.characterName && profile.characterName !== 'The Boss') {
    return profile.characterName;
  }
  return profile.username || profile.characterName || 'The Boss';
}

export function hydrateProfile(raw: unknown): PlayerProfileState {
  const base = createDefaultProfile();
  if (!raw || typeof raw !== 'object') return base;
  const src = raw as Partial<PlayerProfileState>;

  const entitlements = Array.isArray(src.entitlements)
    ? Array.from(new Set(src.entitlements.filter((s): s is string => typeof s === 'string')))
    : [];

  const unlockedAchievements: Record<string, AchievementUnlockRecord> = {};
  if (src.unlockedAchievements && typeof src.unlockedAchievements === 'object') {
    for (const [k, v] of Object.entries(src.unlockedAchievements)) {
      if (v && typeof v === 'object') {
        const rec = v as Partial<AchievementUnlockRecord>;
        unlockedAchievements[k] = {
          unlockedAt: typeof rec.unlockedAt === 'number' && Number.isFinite(rec.unlockedAt) ? rec.unlockedAt : base.createdAt,
          runDay: typeof rec.runDay === 'number' && Number.isFinite(rec.runDay) ? Math.max(1, Math.floor(rec.runDay)) : 1,
        };
      }
    }
  }

  const avatarCand = typeof src.avatarId === 'string' && AVATAR_MAP[src.avatarId] ? AVATAR_MAP[src.avatarId] : AVATAR_MAP.noir_fedora;
  const titleCand = typeof src.titleId === 'string' && TITLE_MAP[src.titleId] ? TITLE_MAP[src.titleId] : TITLE_MAP.street_dealer;
  const frameCand = typeof src.frameId === 'string' && FRAME_MAP[src.frameId] ? FRAME_MAP[src.frameId] : FRAME_MAP.obsidian_matte;

  const avatarId = isCosmeticUnlocked(avatarCand, unlockedAchievements, entitlements) ? avatarCand.id : 'noir_fedora';
  const titleId = isCosmeticUnlocked(titleCand, unlockedAchievements, entitlements) ? titleCand.id : 'street_dealer';
  const frameId = isCosmeticUnlocked(frameCand, unlockedAchievements, entitlements) ? frameCand.id : 'obsidian_matte';

  const rawCareer = (src.career && typeof src.career === 'object' ? src.career : {}) as Partial<LifetimeCareerStats>;
  const safeNum = (n: unknown, fallback = 0) =>
    typeof n === 'number' && Number.isFinite(n) && n >= 0 ? Math.round(n) : fallback;

  const hallOfFame: HallOfFameEntry[] = Array.isArray(src.hallOfFame)
    ? src.hallOfFame
        .filter((e): e is HallOfFameEntry => Boolean(e && typeof e === 'object' && typeof e.id === 'string'))
        .slice(0, 10)
    : [];

  const rawUsername = typeof src.username === 'string' ? validateUsername(src.username) : null;
  const accountMode: AccountMode = src.accountMode === 'linked' && rawUsername?.valid ? 'linked' : 'guest';

  return {
    schemaVersion: PROFILE_SCHEMA_VERSION,
    profileId: typeof src.profileId === 'string' && src.profileId.trim() ? src.profileId.slice(0, 24) : base.profileId,
    guestTag: typeof src.guestTag === 'string' && src.guestTag.trim() ? src.guestTag.slice(0, 24) : base.guestTag,
    accountMode,
    authProvider:
      accountMode === 'linked' && (src.authProvider === 'google' || src.authProvider === 'email')
        ? src.authProvider
        : 'none',
    username: accountMode === 'linked' && rawUsername?.valid ? rawUsername.normalized : null,
    usernameChangedAt:
      typeof src.usernameChangedAt === 'number' && Number.isFinite(src.usernameChangedAt)
        ? src.usernameChangedAt
        : null,
    characterName: typeof src.characterName === 'string' ? sanitizeCharacterName(src.characterName) : base.characterName,
    avatarId,
    titleId,
    frameId,
    entitlements,
    unlockedAchievements,
    career: {
      runsPlayed: safeNum(rawCareer.runsPlayed),
      runsWon: safeNum(rawCareer.runsWon),
      pureIronmanRuns: safeNum(rawCareer.pureIronmanRuns),
      peakNetWorth: safeNum(rawCareer.peakNetWorth),
      peakNetWorthCityId:
        typeof rawCareer.peakNetWorthCityId === 'string' && CITY_MAP[rawCareer.peakNetWorthCityId]
          ? rawCareer.peakNetWorthCityId
          : 'bronx',
      longestDaysSurvived: Math.max(1, safeNum(rawCareer.longestDaysSurvived, 1)),
      highestRank: Math.max(1, Math.min(8, safeNum(rawCareer.highestRank, 1))),
      godfatherWins: safeNum(rawCareer.godfatherWins),
      careerXp: safeNum(rawCareer.careerXp),
    },
    hallOfFame,
    recordedRunSignatures: Array.isArray(src.recordedRunSignatures)
      ? src.recordedRunSignatures.filter((s): s is string => typeof s === 'string').slice(-30)
      : [],
    preferences: {
      autoResumeLastRun: Boolean(src.preferences?.autoResumeLastRun),
    },
    createdAt: typeof src.createdAt === 'number' && Number.isFinite(src.createdAt) ? src.createdAt : base.createdAt,
    updatedAt: typeof src.updatedAt === 'number' && Number.isFinite(src.updatedAt) ? src.updatedAt : base.updatedAt,
    syncVersion: Math.max(1, safeNum(src.syncVersion, 1)),
  };
}

export function readSavedProfile(): PlayerProfileState {
  if (typeof localStorage === 'undefined') return createDefaultProfile();
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return createDefaultProfile();
    return hydrateProfile(JSON.parse(raw));
  } catch {
    return createDefaultProfile();
  }
}

export function writeSavedProfile(profile: PlayerProfileState): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage quota
  }
}

export function deleteSavedProfile(): PlayerProfileState {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(PROFILE_STORAGE_KEY);
    } catch {
      // ignore storage restriction
    }
  }
  return createDefaultProfile();
}

export function exportProfileJson(profile: PlayerProfileState): string {
  return JSON.stringify(
    {
      format: 'black_ledger_profile',
      schemaVersion: PROFILE_SCHEMA_VERSION,
      exportedAt: Date.now(),
      profile,
    },
    null,
    2
  );
}

export function importProfileJson(rawText: string): PlayerProfileState | null {
  try {
    const parsed = JSON.parse(rawText) as { format?: string; profile?: unknown } | PlayerProfileState;
    if (parsed && typeof parsed === 'object' && 'format' in parsed && parsed.format === 'black_ledger_profile') {
      return hydrateProfile(parsed.profile);
    }
    if (parsed && typeof parsed === 'object' && 'profileId' in parsed) {
      return hydrateProfile(parsed);
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Pure, idempotent live progress evaluator (safe for React useMemo).
 * - Strict Sandbox Isolation: if sandboxUsed === true, ZERO achievements, career stats, or Hall of Fame entries change.
 * - Pure Ironman Certification: awards `pure_ironman_seal` when winning or surpassing Day 90 with zero Sandbox & zero Rewind.
 */
export function evaluateLiveProfileProgress(
  base: PlayerProfileState,
  state: GameState,
  opts: {
    myActorId?: string;
    sandboxUsed: boolean;
    rewindUsed: boolean;
    academyCompletedCount: number;
    isOnline?: boolean;
  }
): PlayerProfileState {
  const actorId = opts.myActorId ?? 'player';
  let changed = false;
  const unlocked = { ...base.unlockedAchievements };
  let career = { ...base.career };
  let hallOfFame = base.hallOfFame;
  let recordedRunSignatures = base.recordedRunSignatures;

  const grantAchievement = (achId: string, runDay: number) => {
    if (unlocked[achId]) return;
    const def = PROFILE_ACHIEVEMENTS.find((a) => a.id === achId);
    if (!def) return;
    unlocked[achId] = { unlockedAt: base.updatedAt, runDay };
    career = { ...career, careerXp: career.careerXp + def.xpReward };
    changed = true;
  };

  if (opts.academyCompletedCount >= 5) {
    grantAchievement('academy_graduate', 1);
  }

  if (!opts.sandboxUsed && !opts.isOnline) {
    const nw = Math.round(getNetWorth(state, actorId));
    const rep = getReputationEffects(state, actorId);
    const cleanEquity = Math.round(
      (state.cleanCash || 0) + (state.bank?.checking || 0) + (state.bank?.offshore || 0)
    );
    const arrests = state.wanted?.timesArrested ?? 0;
    const isGodfather = state.council?.godfatherId === actorId;
    const isPureIronman = !opts.sandboxUsed && !opts.rewindUsed;

    if (nw > career.peakNetWorth) {
      career = { ...career, peakNetWorth: nw, peakNetWorthCityId: state.cityId };
      changed = true;
    }
    if (state.day > career.longestDaysSurvived) {
      career = { ...career, longestDaysSurvived: state.day };
      changed = true;
    }
    if (rep.rank > career.highestRank) {
      career = { ...career, highestRank: rep.rank };
      changed = true;
    }

    if (state.day > 1 && state.debt <= 0) grantAchievement('debt_free', state.day);
    if (nw >= 1_000_000) grantAchievement('first_million', state.day);
    if (nw >= 100_000_000) grantAchievement('billionaire_don', state.day);
    if ((state.assets || []).length >= 2) grantAchievement('industrial_baron', state.day);
    if (cleanEquity >= 500_000) grantAchievement('clean_launderer', state.day);
    if (rep.rank >= 4 && arrests === 0) grantAchievement('ghost_operator', state.day);
    if ((state.bank?.offshore || 0) >= 50_000) grantAchievement('offshore_shield', state.day);
    if (isGodfather) grantAchievement('godfather_chair', state.day);
    if (rep.rank >= 7) grantAchievement('cartel_boss_rank', state.day);
    if (isPureIronman && (state.victory || state.day >= 90)) {
      grantAchievement('pure_ironman_seal', state.day);
    }

    if (state.gameOver) {
      const sig = `${state.day}_${nw}_${rep.rank}_${state.difficulty || 'medium'}_${state.durationMode}_${state.victory ? 'W' : 'L'}`;
      if (!recordedRunSignatures.includes(sig)) {
        if (state.victory) grantAchievement('campaign_victor', state.day);
        const runXp =
          Math.min(600, state.day * 2) +
          (state.victory ? 300 : 50) +
          (isPureIronman && state.victory ? 250 : 0);
        career = {
          ...career,
          runsPlayed: career.runsPlayed + 1,
          runsWon: career.runsWon + (state.victory ? 1 : 0),
          pureIronmanRuns: career.pureIronmanRuns + (isPureIronman && state.victory ? 1 : 0),
          godfatherWins: career.godfatherWins + (isGodfather ? 1 : 0),
          careerXp: career.careerXp + runXp,
        };
        const entry: HallOfFameEntry = {
          id: `hof_${sig}`,
          characterName: base.characterName,
          day: state.day,
          netWorth: nw,
          rank: rep.rank,
          difficulty: state.difficulty || 'medium',
          durationMode: state.durationMode,
          gameMode: state.gameMode || 'tycoon',
          victory: Boolean(state.victory),
          pureIronman: isPureIronman,
          cityId: state.cityId,
          recordedAt: base.updatedAt,
        };
        hallOfFame = [...hallOfFame, entry]
          .sort((a, b) => Number(b.victory) - Number(a.victory) || b.netWorth - a.netWorth || b.day - a.day)
          .slice(0, 10);
        recordedRunSignatures = [...recordedRunSignatures, sig].slice(-30);
        changed = true;
      }
    }
  }

  if (!changed) return base;
  return {
    ...base,
    unlockedAchievements: unlocked,
    career,
    hallOfFame,
    recordedRunSignatures,
    syncVersion: base.syncVersion + 1,
  };
}
