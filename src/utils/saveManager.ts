import { CITY_MAP } from '../data/cities';
import { COMMODITIES, COMMODITY_MAP } from '../data/commodities';
import { DIFFICULTY_CONFIGS } from '../data/difficulty';
import { normalizeCustomVictory, normalizeVictoryGoal } from '../data/modes';
import { getRankConfig } from '../data/reputation';
import {
  CARGO_UPGRADES,
  DURATION_CONFIGS,
  FRONT_UPGRADES,
  normalizeGangState,
} from '../data/upgrades';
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
import { normalizeWantedState } from '../engine/wanted';
import { normalizeUnderworldRepState } from '../engine/underworld';
import { normalizeBulkMarketState } from '../engine/bulkMarket';
import { normalizeMarketControl } from '../engine/monopoly';
import { normalizeSyndicateWorldState } from '../engine/syndicates';
import { getCouncilLegitimacy, sanitizeActiveDecrees } from '../engine/councilDecrees';
import { normalizeWarfareState } from '../engine/warfare';
import { normalizeProductionAssets } from '../engine/assets';
import { normalizeMapEvents } from '../engine/worldEvents';
import { CartelPricingPolicy, DifficultyLevel, DurationMode, GameMode, GameState, LegalCase, RaidEncounter } from '../engine/types';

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
  gameMode?: GameMode;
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
  integritySeal?: string;
  state: GameState;
}

function isPlainRecord(val: unknown): val is Record<string, any> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

/** P3-06 Security: Strictly sanitize activeRaid from imported saves so negative bribeCost can never mint cash! */
function sanitizeRaidEncounter(raw: unknown): RaidEncounter | null {
  if (!isPlainRecord(raw)) return null;
  const agency = raw.agency === 'fbi' ? 'fbi' : raw.agency === 'police' ? 'police' : null;
  if (!agency) return null;
  const clampInt = (v: unknown, min: number, max: number, fb: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.round(v))) : fb;
  return {
    agency,
    severity: clampInt(raw.severity, 1, 10, agency === 'fbi' ? 6 : 3),
    requiredFirepower: clampInt(raw.requiredFirepower, 10, 50_000, 100),
    bribeCost: clampInt(raw.bribeCost, 1_000, 50_000_000, 15_000),
    bribeChance: clampInt(raw.bribeChance, 0, 100, 60),
    bailCost: clampInt(raw.bailCost, 1_000, 50_000_000, 10_000),
    escapeChance: clampInt(raw.escapeChance, 0, 100, 35),
    firefightChance: clampInt(raw.firefightChance, 0, 100, 0),
    reasonAr: typeof raw.reasonAr === 'string' ? raw.reasonAr.slice(0, 200) : 'مداهمة أمنية',
    reasonEn: typeof raw.reasonEn === 'string' ? raw.reasonEn.slice(0, 200) : 'Active raid',
    ...(raw.fallGuyCost !== undefined ? { fallGuyCost: clampInt(raw.fallGuyCost, 0, 50_000_000, 5_000) } : {}),
    ...(raw.fallGuyCount !== undefined ? { fallGuyCount: clampInt(raw.fallGuyCount, 1, 10, 1) } : {}),
    ...(raw.fallGuyMinRank !== undefined ? { fallGuyMinRank: clampInt(raw.fallGuyMinRank, 1, 4, 1) } : {}),
    ...(raw.fallGuyAltCount !== undefined ? { fallGuyAltCount: clampInt(raw.fallGuyAltCount, 1, 12, 2) } : {}),
    ...(raw.fallGuyLoyaltyHit !== undefined ? { fallGuyLoyaltyHit: clampInt(raw.fallGuyLoyaltyHit, 0, 100, 25) } : {}),
  };
}

/** P3-06 Security: Strictly sanitize activeTrial from imported saves */
function sanitizeLegalCase(raw: unknown): LegalCase | null {
  if (!isPlainRecord(raw)) return null;
  const agency = raw.agency === 'fbi' ? 'fbi' : raw.agency === 'police' ? 'police' : null;
  if (!agency) return null;
  const clampInt = (v: unknown, min: number, max: number, fb: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.round(v))) : fb;
  return {
    agency,
    caseStrength: clampInt(raw.caseStrength, 0, 100, 50),
    bailCost: clampInt(raw.bailCost, 0, 50_000_000, 10_000),
    pleaFine: clampInt(raw.pleaFine, 0, 50_000_000, 20_000),
    defenseLegalFee: clampInt(raw.defenseLegalFee, 0, 50_000_000, 10_000),
    acquittalChance: clampInt(raw.acquittalChance, 0, 100, 40),
    defenseWinChance: clampInt(raw.defenseWinChance, 0, 100, 40),
    seizedCargoValue: clampInt(raw.seizedCargoValue, 0, 500_000_000, 0),
    seizedDirtyCash: clampInt(raw.seizedDirtyCash, 0, 500_000_000, 0),
    reasonAr: typeof raw.reasonAr === 'string' ? raw.reasonAr.slice(0, 200) : 'قضية قانونية',
    reasonEn: typeof raw.reasonEn === 'string' ? raw.reasonEn.slice(0, 200) : 'Legal case',
  };
}

/**
 * Deterministic FNV-1a seal over (integrity + state) to detect casual text-editor tampering
 * (e.g. changing "sandbox" -> "ironman" inside an exported .blsave file).
 */
export function computeIntegritySeal(
  state: GameState,
  integrity: RunIntegrity
): string {
  const input = `BL_SEAL_V1|${integrity}|${JSON.stringify(state)}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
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
  const safeNum = (v: unknown, fallback: number = 0) =>
    typeof v === 'number' && Number.isFinite(v) ? v : fallback;

  // DATA-01: Validate difficulty, durationMode & maxDays against strict allowlists
  const rawDiff = parsed.difficulty;
  const diff: DifficultyLevel =
    typeof rawDiff === 'string' && rawDiff in DIFFICULTY_CONFIGS
      ? (rawDiff as DifficultyLevel)
      : 'medium';
  const rawDur = parsed.durationMode;
  const durationMode: DurationMode =
    typeof rawDur === 'string' && rawDur in DURATION_CONFIGS
      ? (rawDur as DurationMode)
      : '90d';
  const defaultMaxDays = DURATION_CONFIGS[durationMode].days;
  const maxDays =
    parsed.maxDays === null
      ? null
      : typeof parsed.maxDays === 'number' && Number.isFinite(parsed.maxDays) && parsed.maxDays >= 1
      ? Math.floor(parsed.maxDays)
      : defaultMaxDays;

  const cityId = typeof parsed.cityId === 'string' && CITY_MAP[parsed.cityId] ? parsed.cityId : 'bronx';
  const cleanSaturation = isPlainRecord(parsed.saturation) ? parsed.saturation : {};
  const cleanRouteHeat = isPlainRecord(parsed.routeHeat) ? parsed.routeHeat : {};
  const cleanThirst = isPlainRecord(parsed.thirst) ? parsed.thirst : {};

  // DATA-01: Verify ALL 20 commodities exist in prices with valid finite stock/price
  const rawPrices = isPlainRecord(parsed.prices) ? parsed.prices : null;
  const pricesComplete =
    rawPrices !== null &&
    COMMODITIES.every((c) => {
      const entry = rawPrices[c.id];
      return (
        isPlainRecord(entry) &&
        typeof entry.price === 'number' &&
        Number.isFinite(entry.price) &&
        entry.price > 0 &&
        typeof entry.stock === 'number' &&
        Number.isFinite(entry.stock)
      );
    });

  let prices = rawPrices as GameState['prices'];
  let prngState = Math.floor(safeNum(parsed.prngState, 12345)) >>> 0;
  if (!pricesComplete) {
    const gen = generateCityPrices(
      cityId,
      cleanSaturation,
      rawPrices as GameState['prices'] | null,
      prngState || 12345,
      diff,
      false,
      cleanThirst
    );
    prices = gen.prices;
    prngState = gen.nextPrng;
  }

  // DATA-01: Deep-sanitize inventory map (reject non-objects, invalid commodity IDs, NaN/<=0 qty)
  const cleanInventory: GameState['inventory'] = {};
  if (isPlainRecord(parsed.inventory)) {
    for (const [cid, slot] of Object.entries(parsed.inventory)) {
      if (!COMMODITY_MAP[cid] || !isPlainRecord(slot)) continue;
      const qty = Math.floor(safeNum(slot.qty, 0));
      if (qty <= 0) continue;
      cleanInventory[cid] = {
        qty,
        avgCost: Math.max(1, Math.round(safeNum(slot.avgCost, COMMODITY_MAP[cid].basePrice))),
        purity: Math.max(0.5, Math.min(2.0, safeNum(slot.purity, 1))),
      };
    }
  }

  // DATA-01: Deep-sanitize stashHouses map
  const cleanStashHouses: NonNullable<GameState['stashHouses']> = {};
  if (isPlainRecord(parsed.stashHouses)) {
    for (const [shCity, house] of Object.entries(parsed.stashHouses)) {
      if (!CITY_MAP[shCity] || !isPlainRecord(house)) continue;
      const level = Math.max(1, Math.min(3, Math.floor(safeNum(house.level, 1))));
      const items: NonNullable<GameState['stashHouses']>[string]['items'] = {};
      if (isPlainRecord(house.items)) {
        for (const [cid, st] of Object.entries(house.items)) {
          if (!COMMODITY_MAP[cid] || !isPlainRecord(st)) continue;
          const qty = Math.floor(safeNum(st.qty, 0));
          if (qty <= 0) continue;
          items[cid] = {
            qty,
            avgCost: Math.max(1, Math.round(safeNum(st.avgCost, COMMODITY_MAP[cid].basePrice))),
            purity: Math.max(0.5, Math.min(2.0, safeNum(st.purity, 1))),
            dripEnabled: Boolean(st.dripEnabled),
          };
        }
      }
      cleanStashHouses[shCity] = {
        cityId: shCity,
        level,
        capacity: Math.max(100, Math.round(safeNum(house.capacity, 350))),
        dailyUpkeep: Math.max(0, Math.round(safeNum(house.dailyUpkeep, 160))),
        items,
        ownerId:
          typeof house.ownerId === 'string' && house.ownerId.trim()
            ? house.ownerId.slice(0, 80)
            : 'player',
      };
    }
  }

  const hydratedDay = Math.max(1, Math.floor(safeNum(parsed.day, 1)));
  const councilBase = isPlainRecord(parsed.council)
    ? {
        ...createInitialCouncil(),
        ...parsed.council,
        electionInterval: ELECTION_CYCLE_DAYS,
        legitimacy: getCouncilLegitimacy(parsed.council),
        activeDecrees: sanitizeActiveDecrees(parsed.council.activeDecrees, hydratedDay),
      }
    : createInitialCouncil();

  // Refresh countdown window so an old wall-clock timestamp never auto-closes the vote immediately on load.
  if (councilBase.electionPending) {
    councilBase.electionDeadlineTs = Date.now() + ELECTION_WINDOW_SECONDS * 1000;
  }

  const safeBank = isPlainRecord(parsed.bank)
    ? parsed.bank
    : {
        checking: 0,
        offshore: 0,
        offshoreUnlocked: false,
        cds: [],
        bonds: [],
      };
  const cleanCds = Array.isArray(safeBank.cds)
    ? safeBank.cds.filter(
        (cd) =>
          isPlainRecord(cd) &&
          typeof cd.id === 'string' &&
          typeof cd.principal === 'number' &&
          Number.isFinite(cd.principal) &&
          cd.principal > 0
      )
    : [];
  const cleanBonds = Array.isArray(safeBank.bonds)
    ? safeBank.bonds.filter(
        (b) =>
          isPlainRecord(b) &&
          typeof b.id === 'string' &&
          typeof b.principal === 'number' &&
          Number.isFinite(b.principal) &&
          b.principal > 0
      )
    : [];
  const cleanAssets = normalizeProductionAssets(parsed.assets);
  const cleanListings = Array.isArray(parsed.wholesaleListings)
    ? parsed.wholesaleListings.filter(
        (l) =>
          isPlainRecord(l) &&
          typeof l.id === 'string' &&
          COMMODITY_MAP[l.commodityId] &&
          CITY_MAP[l.cityId] &&
          typeof l.qty === 'number' &&
          Number.isFinite(l.qty) &&
          l.qty > 0
      )
    : [];
  const cleanCityPolicies: Record<string, CartelPricingPolicy> = {};
  if (isPlainRecord(parsed.cityCartelPolicies)) {
    for (const [cid, pol] of Object.entries(parsed.cityCartelPolicies)) {
      if (CITY_MAP[cid] && (pol === 'undercut' || pol === 'balanced' || pol === 'squeeze')) {
        cleanCityPolicies[cid] = pol;
      }
    }
  }
  // Audit Bug #4 Fix: Allow empty rivals[] in Domination mode after eliminating all Dons (Continue Endless)
  // so dead Dons NEVER resurrect from the grave on page reload!
  const hasEliminatedDons = Boolean(
    (isPlainRecord(parsed.warfare) && Number(parsed.warfare.eliminatedCount) > 0) ||
      (isPlainRecord(parsed.syndicateWorld) &&
        Array.isArray(parsed.syndicateWorld.fallenSyndicates) &&
        parsed.syndicateWorld.fallenSyndicates.length > 0)
  );
  const validRivalsArray =
    Array.isArray(parsed.rivals) &&
    parsed.rivals.every((r) => isPlainRecord(r) && typeof r.id === 'string' && Number.isFinite(r.netWorth));
  const cleanRivals =
    validRivalsArray && (parsed.rivals.length > 0 || hasEliminatedDons)
      ? parsed.rivals
      : createInitialRivals(diff);
  const hydratedVictoryGoal = normalizeVictoryGoal(parsed.victoryGoal);

  return {
    ...parsed,
    day: Math.max(1, Math.floor(safeNum(parsed.day, 1))),
    maxDays,
    durationMode,
    cityId,
    prngState,
    prices,
    difficulty: diff,
    gameMode: parsed.gameMode === 'domination' ? 'domination' : 'tycoon',
    victoryGoal: hydratedVictoryGoal,
    customVictory: normalizeCustomVictory(parsed.customVictory, hydratedVictoryGoal, durationMode),
    dirtyCash: Math.max(0, Math.round(safeNum(parsed.dirtyCash, 0))),
    cleanCash: Math.max(0, Math.round(safeNum(parsed.cleanCash, 0))),
    debt: Math.max(0, Math.round(safeNum(parsed.debt, 0))),
    debtInterestRate: Math.max(0, Math.min(0.25, safeNum(parsed.debtInterestRate, 0.025))),
    heat: Math.max(0, Math.min(100, safeNum(parsed.heat, 0))),
    suspicion: Math.max(0, Math.min(100, safeNum(parsed.suspicion, 0))),
    launderedToday: Math.max(0, Math.round(safeNum(parsed.launderedToday, 0))),
    bankDepositedToday: Math.max(0, Math.round(safeNum(parsed.bankDepositedToday, 0))),
    bankWithdrawnToday: Math.max(0, Math.round(safeNum(parsed.bankWithdrawnToday, 0))),
    offshoreWithdrawnToday: Math.max(0, Math.round(safeNum(parsed.offshoreWithdrawnToday, 0))),
    streetBoughtToday: isPlainRecord(parsed.streetBoughtToday) ? parsed.streetBoughtToday : {},
    frontLevel: Math.max(0, Math.min(FRONT_UPGRADES.length - 1, Math.floor(safeNum(parsed.frontLevel, 0)))),
    cargoLevel: Math.max(0, Math.min(CARGO_UPGRADES.length - 1, Math.floor(safeNum(parsed.cargoLevel, 0)))),
    hustledToday: Boolean(parsed.hustledToday),
    raidImmunityUntilDay: Math.max(0, Math.floor(safeNum(parsed.raidImmunityUntilDay, 0))),
    policeRaidImmunityUntilDay: Math.max(0, Math.floor(safeNum(parsed.policeRaidImmunityUntilDay, 0))),
    inventory: cleanInventory,
    saturation: cleanSaturation,
    routeHeat: cleanRouteHeat,
    thirst: cleanThirst,
    stashHouses: cleanStashHouses,
    wholesaleListings: cleanListings,
    cartelPolicy:
      parsed.cartelPolicy === 'undercut' || parsed.cartelPolicy === 'squeeze'
        ? parsed.cartelPolicy
        : 'balanced',
    cityCartelPolicies: cleanCityPolicies,
    marketControl: normalizeMarketControl(parsed.marketControl, cleanRivals),
    precursors: Math.max(0, Math.min(500, Math.floor(safeNum(parsed.precursors, 0)))),
    bank: {
      checking: Math.max(0, Math.round(safeNum(safeBank.checking, 0))),
      offshore: Math.max(0, Math.round(safeNum(safeBank.offshore, 0))),
      offshoreUnlocked: Boolean(safeBank.offshoreUnlocked),
      lastOffshoreInterestDay: Math.max(0, Math.floor(safeNum(safeBank.lastOffshoreInterestDay, 0))),
      cds: cleanCds,
      bonds: cleanBonds,
    },
    assets: cleanAssets,
    activeTrial: sanitizeLegalCase(parsed.activeTrial),
    activeRaid: sanitizeRaidEncounter(parsed.activeRaid),
    pagerLog: Array.isArray(parsed.pagerLog) ? parsed.pagerLog : [],
    gang: normalizeGangState(isPlainRecord(parsed.gang) ? parsed.gang : ({} as GameState['gang'])),
    rivals: cleanRivals,
    syndicateWorld: normalizeSyndicateWorldState(parsed.syndicateWorld, cleanRivals, diff),
    warfare: normalizeWarfareState(parsed.warfare),
    council: councilBase,
    reputation: normalizeReputationState(parsed.reputation),
    loanShark: normalizeLoanSharkState(parsed.loanShark),
    ledger: normalizeLedgerState(parsed.ledger),
    heatOps: normalizeHeatOpsState(parsed.heatOps),
    wanted: normalizeWantedState(parsed.wanted),
    underworldRep: normalizeUnderworldRepState(parsed.underworldRep),
    bulkMarket: normalizeBulkMarketState(parsed.bulkMarket),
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

  const integrity = computeRunIntegrity(state, sandboxUsed);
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
      gameMode: state.gameMode === 'domination' ? 'domination' : 'tycoon',
      cityId: state.cityId,
      netWorth: getNetWorth(state, 'player'),
      rank: repFx.rank,
      isSnitch: repFx.isSnitch,
      integrity,
      gameOver: Boolean(state.gameOver),
      victory: Boolean(state.victory),
    },
    integritySeal: computeIntegritySeal(state, integrity),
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
      if (parsed?.magic === SAVE_MAGIC && isPlainRecord(parsed.state)) {
        const hydrated = hydrateSavedState(parsed.state);
        const hasValidMeta =
          isPlainRecord(parsed.meta) &&
          typeof parsed.meta.day === 'number' &&
          typeof parsed.meta.netWorth === 'number' &&
          typeof parsed.meta.rank === 'number';
        if (hasValidMeta) {
          return { ...parsed, state: hydrated };
        }
        return buildSaveEnvelope(
          hydrated,
          'autosave',
          'Auto-Save',
          parsed?.meta?.integrity === 'sandbox'
        );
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
      if (!isPlainRecord(entry) || entry.magic !== SAVE_MAGIC || !isPlainRecord(entry.state)) {
        return null;
      }
      const hasValidMeta =
        isPlainRecord(entry.meta) &&
        typeof entry.meta.day === 'number' &&
        typeof entry.meta.netWorth === 'number' &&
        typeof entry.meta.rank === 'number';
      if (hasValidMeta) return entry as SaveEnvelope;
      const hydrated = hydrateSavedState(entry.state as GameState);
      return buildSaveEnvelope(
        hydrated,
        `slot-${idx + 1}`,
        typeof entry.meta?.label === 'string' ? entry.meta.label : `Slot ${idx + 1}`,
        entry.meta?.integrity === 'sandbox'
      );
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
    // Security: Strip prototype-pollution keys (__proto__, constructor, prototype) during JSON parse
    const parsed = JSON.parse(rawText, (key, value) =>
      key === '__proto__' || key === 'constructor' || key === 'prototype' ? undefined : value
    );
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
    let sandboxUsed = parsed?.meta?.integrity === 'sandbox';
    if (!sandboxUsed && parsed.magic === SAVE_MAGIC && isPlainRecord(parsed.meta)) {
      const claimedIntegrity: RunIntegrity =
        parsed.meta.integrity === 'ironman'
          ? 'ironman'
          : parsed.meta.integrity === 'standard'
          ? 'standard'
          : 'sandbox';
      if (typeof parsed.integritySeal === 'string') {
        const expectedSeal = computeIntegritySeal(rawState, claimedIntegrity);
        if (parsed.integritySeal !== expectedSeal) {
          sandboxUsed = true;
        }
      } else if (claimedIntegrity === 'ironman') {
        sandboxUsed = true;
      }
    } else if (!sandboxUsed && hydrated.difficulty === 'legendary') {
      // P3-06 Security: Stripping SAVE_MAGIC/meta/integritySeal from a Legendary save can NEVER forge a clean Ironman seal!
      sandboxUsed = true;
    }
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
