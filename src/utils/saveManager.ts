import { CITY_MAP } from '../data/cities';
import { getRankConfig } from '../data/reputation';
import { normalizeGangState } from '../data/upgrades';
import {
  ELECTION_CYCLE_DAYS,
  ELECTION_WINDOW_SECONDS,
  createInitialCouncil,
  createInitialRivals,
} from '../engine/council';
import { generateCityPrices, getNetWorth } from '../engine/market';
import {
  getReputationEffects,
  normalizeReputationState,
} from '../engine/reputation';
import { normalizeLedgerState } from '../engine/ledger';
import { normalizeLoanSharkState } from '../engine/loanShark';
import { normalizeHeatOpsState } from '../engine/heatOps';
import { normalizeMapEvents } from '../engine/worldEvents';
import { DifficultyLevel, DurationMode, GameState } from '../engine/types';

export const SAVE_SCHEMA_VERSION = 1;
export const SAVE_MAGIC = 'BLACK_LEDGER_SAVE' as const;
export const MAX_MANUAL_SLOTS = 5;

export const LEGACY_AUTOSAVE_KEY = 'black_ledger_v03_save';
export const AUTOSAVE_KEY = 'black_ledger_autosave_v1';
export const MANUAL_SLOTS_KEY = 'black_ledger_manual_slots_v1';

export type RunIntegrity = 'ironman' | 'standard' | 'sandbox';

export interface SaveMetadata {
  label: string;
  savedAt: number;
  day: number;
  maxDays: number | null;
  durationMode: DurationMode;
  difficulty: DifficultyLevel;
  cityId: string;
  netWorth: number;
  rank: number;
  isSnitch: boolean;
  integrity: RunIntegrity;
  gameOver: boolean;
  victory: boolean;
}

export interface SaveEnvelope {
  schemaVersion: number;
  magic: typeof SAVE_MAGIC;
  slotId: string;
  meta: SaveMetadata;
  state: GameState;
}

export interface SaveOpResult {
  ok: boolean;
  errorAr?: string;
  errorEn?: string;
  slots?: (SaveEnvelope | null)[];
  envelope?: SaveEnvelope;
}

/**
 * Single source of truth for hydrating any saved GameState (legacy or v1).
 * Safely backfills newer fields and refreshes expired election timers on load.
 */
export function hydrateSavedState(parsed: GameState): GameState {
  const diff: DifficultyLevel = parsed.difficulty || 'medium';
  const cityId = CITY_MAP[parsed.cityId] ? parsed.cityId : 'bronx';
  const firstPrice = Object.values(parsed.prices || {})[0];
  let prices = parsed.prices;
  let prngState = parsed.prngState;

  if (!firstPrice || typeof firstPrice.stock !== 'number') {
    const gen = generateCityPrices(
      cityId,
      parsed.saturation || {},
      parsed.prices || null,
      prngState || 12345,
      diff,
      false,
      parsed.thirst || {}
    );
    prices = gen.prices;
    prngState = gen.nextPrng;
  }

  const councilBase = parsed.council
    ? {
        ...createInitialCouncil(),
        ...parsed.council,
        electionInterval: ELECTION_CYCLE_DAYS,
      }
    : createInitialCouncil();

  // If loading a save while an election is pending, refresh the countdown window
  // so an old wall-clock timestamp never auto-closes the vote immediately on load.
  if (councilBase.electionPending) {
    councilBase.electionDeadlineTs = Date.now() + ELECTION_WINDOW_SECONDS * 1000;
  }

  return {
    ...parsed,
    cityId,
    prngState,
    prices,
    difficulty: diff,
    hustledToday: parsed.hustledToday ?? false,
    routeHeat: parsed.routeHeat || {},
    thirst: parsed.thirst || {},
    stashHouses: parsed.stashHouses || {},
    wholesaleListings: parsed.wholesaleListings || [],
    cartelPolicy: parsed.cartelPolicy || 'balanced',
    precursors: parsed.precursors ?? 0,
    assets: parsed.assets || [],
    activeTrial: parsed.activeTrial ?? null,
    gang: normalizeGangState(parsed.gang),
    rivals: parsed.rivals?.length ? parsed.rivals : createInitialRivals(diff),
    council: councilBase,
    reputation: normalizeReputationState(parsed.reputation),
    loanShark: normalizeLoanSharkState(parsed.loanShark),
    ledger: normalizeLedgerState(parsed.ledger),
    heatOps: normalizeHeatOpsState(parsed.heatOps),
    mapEvents: normalizeMapEvents(parsed.mapEvents),
  };
}

export function isCrisisLocked(state: GameState): boolean {
  return Boolean(
    state.activeRaid || state.activeTrial || state.council?.electionPending
  );
}

export function isIronmanDifficulty(difficulty?: DifficultyLevel): boolean {
  return difficulty === 'legendary';
}

export function computeRunIntegrity(
  state: GameState,
  sandboxUsed: boolean
): RunIntegrity {
  if (sandboxUsed) return 'sandbox';
  if (isIronmanDifficulty(state.difficulty)) return 'ironman';
  return 'standard';
}

export function buildSaveEnvelope(
  state: GameState,
  slotId: string,
  label: string,
  sandboxUsed: boolean
): SaveEnvelope {
  const repFx = getReputationEffects(state, 'player');
  const city = CITY_MAP[state.cityId];
  const cleanLabel =
    label.trim().slice(0, 48) ||
    `${city ? city.nameEn : state.cityId} — D${state.day}`;

  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    magic: SAVE_MAGIC,
    slotId,
    meta: {
      label: cleanLabel,
      savedAt: Date.now(),
      day: state.day,
      maxDays: state.maxDays,
      durationMode: state.durationMode,
      difficulty: state.difficulty || 'medium',
      cityId: state.cityId,
      netWorth: getNetWorth(state, 'player'),
      rank: repFx.rank,
      isSnitch: repFx.isSnitch,
      integrity: computeRunIntegrity(state, sandboxUsed),
      gameOver: Boolean(state.gameOver),
      victory: Boolean(state.victory),
    },
    state,
  };
}

function getStorage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

export function writeAutoSave(
  state: GameState,
  sandboxUsed: boolean
): SaveOpResult {
  const storage = getStorage();
  if (!storage) {
    return {
      ok: false,
      errorAr: 'التخزين المحلي غير متاح في هذا المتصفح.',
      errorEn: 'Local storage is unavailable in this browser.',
    };
  }
  try {
    const env = buildSaveEnvelope(state, 'autosave', 'Auto-Save', sandboxUsed);
    storage.setItem(AUTOSAVE_KEY, JSON.stringify(env));
    return { ok: true, envelope: env };
  } catch {
    return {
      ok: false,
      errorAr: 'مساحة التخزين في المتصفح ممتلئة — تعذّر الحفظ التلقائي.',
      errorEn: 'Browser storage quota exceeded — Auto-Save failed.',
    };
  }
}

export function readAutoSave(): SaveEnvelope | null {
  const storage = getStorage();
  if (!storage) return null;

  try {
    const raw = storage.getItem(AUTOSAVE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SaveEnvelope;
      if (parsed?.magic === SAVE_MAGIC && parsed.state) {
        return {
          ...parsed,
          state: hydrateSavedState(parsed.state),
        };
      }
    }
  } catch {
    // fall through to legacy save
  }

  // Backward-compatible fallback to legacy black_ledger_v03_save
  try {
    const legacyRaw = storage.getItem(LEGACY_AUTOSAVE_KEY);
    if (legacyRaw) {
      const legacyState = hydrateSavedState(JSON.parse(legacyRaw) as GameState);
      return buildSaveEnvelope(legacyState, 'autosave', 'Auto-Save', false);
    }
  } catch {
    // ignore corrupted legacy save
  }

  return null;
}

export function readManualSlots(): (SaveEnvelope | null)[] {
  const empty: (SaveEnvelope | null)[] = Array.from(
    { length: MAX_MANUAL_SLOTS },
    () => null
  );
  const storage = getStorage();
  if (!storage) return empty;

  try {
    const raw = storage.getItem(MANUAL_SLOTS_KEY);
    if (!raw) return empty;
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return empty;

    return empty.map((_, idx) => {
      const entry = arr[idx];
      if (!entry || entry.magic !== SAVE_MAGIC || !entry.state) return null;
      return entry as SaveEnvelope;
    });
  } catch {
    return empty;
  }
}

function writeManualSlotsArray(slots: (SaveEnvelope | null)[]): boolean {
  const storage = getStorage();
  if (!storage) return false;
  try {
    storage.setItem(MANUAL_SLOTS_KEY, JSON.stringify(slots));
    return true;
  } catch {
    return false;
  }
}

export function saveToManualSlot(
  slotIndex: number,
  state: GameState,
  label: string,
  sandboxUsed: boolean
): SaveOpResult {
  const slots = readManualSlots();
  if (slotIndex < 0 || slotIndex >= MAX_MANUAL_SLOTS) {
    return {
      ok: false,
      errorAr: 'رقم الخانة غير صالح.',
      errorEn: 'Invalid save slot index.',
      slots,
    };
  }

  if (isIronmanDifficulty(state.difficulty) && !sandboxUsed) {
    return {
      ok: false,
      errorAr:
        'مستوى Legendary يعمل بنظام Ironman الصارم (حفظ تلقائي فقط بدون خانات يدوية). يمكنك تصدير ملف .blsave لنقل الجولة لجهاز آخر.',
      errorEn:
        'Legendary runs enforce Ironman Mode (Auto-Save only, no manual checkpoints). Use Export .blsave to transfer across devices.',
      slots,
    };
  }

  if (isCrisisLocked(state)) {
    return {
      ok: false,
      errorAr:
        'الحفظ اليدوي مغلق أثناء المداهمات والمحاكمات والانتخابات. أنهِ الأزمة أولاً (الحفظ التلقائي يحميك لو أغلقت الجهاز).',
      errorEn:
        'Manual saving is locked during active Raids, Trials, or Elections. Resolve the crisis first (Auto-Save still protects against shutdowns).',
      slots,
    };
  }

  const envelope = buildSaveEnvelope(
    state,
    `slot-${slotIndex + 1}`,
    label,
    sandboxUsed
  );
  const nextSlots = [...slots];
  nextSlots[slotIndex] = envelope;

  if (!writeManualSlotsArray(nextSlots)) {
    return {
      ok: false,
      errorAr: 'تعذّر الحفظ — مساحة التخزين المحلي ممتلئة أو محظورة.',
      errorEn: 'Failed to save — browser storage is full or restricted.',
      slots,
    };
  }

  return { ok: true, envelope, slots: nextSlots };
}

export function loadFromManualSlot(slotIndex: number): SaveOpResult {
  const slots = readManualSlots();
  const entry = slots[slotIndex];
  if (!entry || !entry.state) {
    return {
      ok: false,
      errorAr: 'هذه الخانة فارغة.',
      errorEn: 'This save slot is empty.',
      slots,
    };
  }

  return {
    ok: true,
    envelope: {
      ...entry,
      state: hydrateSavedState(entry.state),
    },
    slots,
  };
}

export function deleteManualSlot(slotIndex: number): (SaveEnvelope | null)[] {
  const slots = readManualSlots();
  if (slotIndex < 0 || slotIndex >= MAX_MANUAL_SLOTS) return slots;
  const nextSlots = [...slots];
  nextSlots[slotIndex] = null;
  writeManualSlotsArray(nextSlots);
  return nextSlots;
}

export function serializeSaveFile(envelope: SaveEnvelope): string {
  return JSON.stringify(envelope, null, 2);
}

export function buildExportFilename(meta: SaveMetadata): string {
  const rankName = getRankConfig(meta.rank).nameEn.replace(/[^a-zA-Z0-9]+/g, '');
  return `BlackLedger_D${meta.day}_R${meta.rank}_${rankName}.blsave`;
}

export function parseAndValidateSaveFile(rawText: string): SaveOpResult {
  if (!rawText || rawText.length > 2_000_000) {
    return {
      ok: false,
      errorAr: 'حجم الملف غير صالح أو فارغ.',
      errorEn: 'File is empty or exceeds maximum save size.',
    };
  }

  try {
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object') {
      return {
        ok: false,
        errorAr: 'ملف الحفظ تالف (صيغة غير صالحة).',
        errorEn: 'Corrupted save file (invalid JSON object).',
      };
    }

    // Support both wrapped SaveEnvelope and raw legacy GameState JSON
    const rawState: GameState | undefined =
      parsed.magic === SAVE_MAGIC && parsed.state ? parsed.state : parsed.day ? parsed : undefined;

    if (
      !rawState ||
      typeof rawState.day !== 'number' ||
      !Number.isFinite(rawState.day) ||
      rawState.day < 1 ||
      typeof rawState.cityId !== 'string' ||
      !rawState.bank ||
      typeof rawState.bank !== 'object' ||
      !rawState.gang ||
      typeof rawState.gang !== 'object'
    ) {
      return {
        ok: false,
        errorAr: 'هذا الملف ليس ملف حفظ صالحًا للعبة Black Ledger.',
        errorEn: 'This file is not a valid Black Ledger save file.',
      };
    }

    const hydrated = hydrateSavedState(rawState);
    const sandboxUsed = parsed?.meta?.integrity === 'sandbox';
    const label =
      typeof parsed?.meta?.label === 'string' && parsed.meta.label.trim()
        ? parsed.meta.label.trim()
        : `Imported D${hydrated.day}`;

    const envelope = buildSaveEnvelope(hydrated, 'imported', label, sandboxUsed);
    return { ok: true, envelope };
  } catch {
    return {
      ok: false,
      errorAr: 'تعذّر قراءة الملف — تأكد أنه ملف .blsave أو JSON سليم.',
      errorEn: 'Failed to parse file — ensure it is a valid .blsave or JSON file.',
    };
  }
}
