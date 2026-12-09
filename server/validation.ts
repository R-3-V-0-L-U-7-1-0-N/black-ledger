import { ASSET_BLUEPRINT_MAP, INPUT_CONTRACTS, PRODUCTION_METHODS } from '../src/data/assets';
import { CITY_MAP } from '../src/data/cities';
import { COMMODITY_MAP } from '../src/data/commodities';
import { GangActionType } from '../src/engine/gangActions';
import {
  AssetTypeId,
  AutoVoteMode,
  BlackmailMode,
  CartelPricingPolicy,
  CombatRankId,
  DifficultyLevel,
  DurationMode,
  ExpandedCouncilDecreeKind,
  FacilityRaidMode,
  GameMode,
  GlobalBulkOrderSide,
  GodfatherDecree,
  InputContractType,
  LawAgencyId,
  LawPerkId,
  MoleManageAction,
  ProductionMethod,
  RunnerRankId,
  VictoryGoalId,
  WeaponId,
  WholesalePriceTier,
} from '../src/engine/types';

/**
 * Runtime Payload Validation & Typed Enum Guards (Phase 2A — L3/L4 Pattern).
 * Zero-dependency strict parsers eliminating every `as any` and `Record<string, any>` across `server/`.
 */

export type ParseResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export type UnknownRecord = Record<string, unknown>;

export function asUnknownRecord(val: unknown): UnknownRecord {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as UnknownRecord)
    : {};
}

export function cleanStr(val: unknown, maxLen: number = 64): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

export function posInt(val: unknown, max: number = 1_000_000_000_000): number | null {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return null;
  const floored = Math.floor(n);
  if (floored <= 0) return null;
  return Math.min(max, floored);
}

export function boundedInt(val: unknown, min: number, max: number): number | null {
  const n = Number(val);
  if (!Number.isFinite(n)) return null;
  const floored = Math.floor(n);
  if (floored < min || floored > max) return null;
  return floored;
}

export function parseBool(val: unknown, fallback: boolean = false): boolean {
  return typeof val === 'boolean' ? val : fallback;
}

// === Strict Domain Enum & Union Guards (100% synced with src/engine/types.ts) ===

const DIFFICULTIES = new Set<string>(['easy', 'medium', 'hard', 'legendary']);
const DURATIONS = new Set<string>(['30d', '90d', '180d', '1y', '5y', '10y', 'endless']);
const GAME_MODES = new Set<string>(['tycoon', 'domination']);
const VICTORY_GOALS = new Set<string>([
  'open',
  'net_worth',
  'rank_apex',
  'monopoly_king',
  'godfather_hegemon',
  'custom',
]);
const WHOLESALE_TIERS = new Set<string>(['undercut', 'market', 'premium']);
const BULK_ORDER_SIDES = new Set<string>(['sell', 'buy']);
const CARTEL_POLICIES = new Set<string>(['undercut', 'balanced', 'squeeze']);
const GODFATHER_DECREES = new Set<string>(['market_tax', 'fbi_tipoff', 'bribe_precinct', 'martial_law']);
const EXPANDED_DECREES = new Set<string>([
  'market_embargo',
  'price_floor',
  'precursor_quota',
  'customs_corridor',
  'pax_mafiosa',
  'council_sanction',
]);
const AUTO_VOTE_MODES = new Set<string>(['manual', 'self', 'random']);
const LAW_AGENCIES = new Set<string>(['local_pd', 'customs_dea', 'fbi', 'interpol']);
const LAW_PERKS = new Set<string>(['wiretap', 'fixer', 'iron_nerve']);
const BLACKMAIL_MODES = new Set<string>(['expunge', 'compromise']);
const MOLE_MANAGE_ACTIONS = new Set<string>(['cover_tracks', 'cut_loose']);
const FACILITY_RAID_MODES = new Set<string>(['smash_grab', 'loot_burn']);
const RAID_CHOICES = new Set<string>(['escape', 'firefight', 'fallguy', 'bribe']);
const TRIAL_CHOICES = new Set<string>(['bail', 'acquittal', 'detention', 'defense', 'plea', 'flip']);
const COMBAT_RANKS_SET = new Set<string>(['soldiers', 'sicarios', 'militia', 'specops']);
const RUNNER_RANKS_SET = new Set<string>(['mules', 'couriers', 'lieutenants', 'capos']);
const WEAPON_IDS_SET = new Set<string>([
  'pistol_9mm',
  'shotgun_tac',
  'smg_mp5',
  'rifle_ak',
  'sniper_50',
  'hmg_m2',
  'rpg_7',
]);
const STATIC_GANG_ACTIONS = new Set<string>([
  'hire_runner',
  'hire_enforcer',
  'upgrade_runner_tier',
  'downgrade_runner_tier',
  'upgrade_enforcer_tier',
  'downgrade_enforcer_tier',
  'upgrade_armory',
  'downgrade_armory',
  'upgrade_ammo_depot',
  'downgrade_ammo_depot',
  'hire_driver',
  'fire_driver',
  'hire_lawyer',
  'fire_lawyer',
  'pay_bonus',
  'buy_light',
  'buy_medium',
  'buy_heavy',
  'restock_all_ammo',
  'maintain_all_weapons',
  'buy_safehouse',
  'sell_safehouse',
  'buy_passport',
  'buy_vehicle',
  'sell_vehicle',
]);

export function parseDifficulty(val: unknown, fallback: DifficultyLevel = 'medium'): DifficultyLevel {
  return typeof val === 'string' && DIFFICULTIES.has(val) ? (val as DifficultyLevel) : fallback;
}

export function parseDuration(val: unknown, fallback: DurationMode = '90d'): DurationMode {
  return typeof val === 'string' && DURATIONS.has(val) ? (val as DurationMode) : fallback;
}

export function parseGameMode(val: unknown, fallback: GameMode = 'tycoon'): GameMode {
  return typeof val === 'string' && GAME_MODES.has(val) ? (val as GameMode) : fallback;
}

export function parseVictoryGoal(val: unknown, fallback: VictoryGoalId = 'open'): VictoryGoalId {
  return typeof val === 'string' && VICTORY_GOALS.has(val) ? (val as VictoryGoalId) : fallback;
}

export function parseAssetTypeId(val: unknown): AssetTypeId | null {
  const s = cleanStr(val, 32);
  return s && s in ASSET_BLUEPRINT_MAP ? (s as AssetTypeId) : null;
}

export function parseProductionMethod(val: unknown): ProductionMethod | null {
  const s = cleanStr(val, 32);
  return s && s in PRODUCTION_METHODS ? (s as ProductionMethod) : null;
}

export function parseInputContract(val: unknown): InputContractType | null {
  const s = cleanStr(val, 32);
  return s && s in INPUT_CONTRACTS ? (s as InputContractType) : null;
}

export function parseWholesaleTier(val: unknown): WholesalePriceTier | null {
  const s = cleanStr(val, 16);
  return WHOLESALE_TIERS.has(s) ? (s as WholesalePriceTier) : null;
}

export function parseBulkOrderSide(val: unknown): GlobalBulkOrderSide {
  const s = cleanStr(val, 16);
  return BULK_ORDER_SIDES.has(s) ? (s as GlobalBulkOrderSide) : 'sell';
}

export function parseCartelPolicy(val: unknown): CartelPricingPolicy | null {
  const s = cleanStr(val, 16);
  return CARTEL_POLICIES.has(s) ? (s as CartelPricingPolicy) : null;
}

export function parseGodfatherDecree(val: unknown): GodfatherDecree | null {
  const s = cleanStr(val, 32);
  return GODFATHER_DECREES.has(s) ? (s as GodfatherDecree) : null;
}

export function parseExpandedDecreeKind(val: unknown): ExpandedCouncilDecreeKind | null {
  const s = cleanStr(val, 32);
  return EXPANDED_DECREES.has(s) ? (s as ExpandedCouncilDecreeKind) : null;
}

export function parseAutoVoteMode(val: unknown): AutoVoteMode | null {
  const s = cleanStr(val, 16);
  return AUTO_VOTE_MODES.has(s) ? (s as AutoVoteMode) : null;
}

export function parseLawAgencyId(val: unknown): LawAgencyId | null {
  const s = cleanStr(val, 24);
  return LAW_AGENCIES.has(s) ? (s as LawAgencyId) : null;
}

export function parseLawPerkId(val: unknown): LawPerkId | null {
  const s = cleanStr(val, 24);
  return LAW_PERKS.has(s) ? (s as LawPerkId) : null;
}

export function parseBlackmailMode(val: unknown): BlackmailMode | null {
  const s = cleanStr(val, 24);
  return BLACKMAIL_MODES.has(s) ? (s as BlackmailMode) : null;
}

export function parseMoleManageAction(val: unknown): MoleManageAction | null {
  const s = cleanStr(val, 24);
  return MOLE_MANAGE_ACTIONS.has(s) ? (s as MoleManageAction) : null;
}

export function parseFacilityRaidMode(val: unknown): FacilityRaidMode | null {
  const s = cleanStr(val, 24);
  return FACILITY_RAID_MODES.has(s) ? (s as FacilityRaidMode) : null;
}

export function parseRaidChoice(val: unknown): 'escape' | 'firefight' | 'fallguy' | 'bribe' | null {
  const s = cleanStr(val, 16);
  return RAID_CHOICES.has(s) ? (s as 'escape' | 'firefight' | 'fallguy' | 'bribe') : null;
}

export function parseTrialChoice(
  val: unknown
): 'bail' | 'acquittal' | 'detention' | 'defense' | 'plea' | 'flip' | null {
  const s = cleanStr(val, 16);
  return TRIAL_CHOICES.has(s)
    ? (s as 'bail' | 'acquittal' | 'detention' | 'defense' | 'plea' | 'flip')
    : null;
}

export function parseBondKind(val: unknown): 'gov' | 'corp' | null {
  return val === 'gov' || val === 'corp' ? val : null;
}

export function parseWashDirection(val: unknown): 'honor' | 'revered' | 'infamous' | null {
  const s = cleanStr(val, 24);
  return s === 'honor' || s === 'revered' || s === 'infamous' ? s : null;
}

export function parseCombatRankId(val: unknown): CombatRankId | null {
  const s = cleanStr(val, 24);
  return COMBAT_RANKS_SET.has(s) ? (s as CombatRankId) : null;
}

export function parseCityId(val: unknown): string | null {
  const s = cleanStr(val, 32);
  return s && Boolean(CITY_MAP[s]) ? s : null;
}

export function parseCommodityId(val: unknown): string | null {
  const s = cleanStr(val, 32);
  return s && Boolean(COMMODITY_MAP[s]) ? s : null;
}

export function parseGangActionType(val: unknown): GangActionType | null {
  const s = cleanStr(val, 48);
  if (!s) return null;
  if (STATIC_GANG_ACTIONS.has(s)) return s as GangActionType;

  const colonIdx = s.indexOf(':');
  if (colonIdx <= 0) return null;
  const prefix = s.slice(0, colonIdx);
  const suffix = s.slice(colonIdx + 1);

  if ((prefix === 'hire_combat' || prefix === 'dismiss_combat') && COMBAT_RANKS_SET.has(suffix)) {
    return `${prefix}:${suffix as CombatRankId}`;
  }
  if ((prefix === 'hire_runner_rank' || prefix === 'dismiss_runner') && RUNNER_RANKS_SET.has(suffix)) {
    return `${prefix}:${suffix as RunnerRankId}`;
  }
  if (
    (prefix === 'buy_weapon' ||
      prefix === 'sell_weapon' ||
      prefix === 'restock_ammo' ||
      prefix === 'sell_ammo' ||
      prefix === 'maintain_weapon') &&
    WEAPON_IDS_SET.has(suffix)
  ) {
    return `${prefix}:${suffix as WeaponId}`;
  }
  return null;
}

// === Socket.IO Envelope Parsers (Typed Schema Contracts for All 6 Client->Server Events) ===

export interface CreateRoomInput {
  playerName: string;
  playerId: string;
  durationMode: DurationMode;
  difficulty: DifficultyLevel;
  gameMode: GameMode;
  victoryGoal: VictoryGoalId;
  password: string;
  sandbox: boolean;
  sandboxPolicy: 'host_gm' | 'open';
  /** Back-compat aliases */
  sandboxEnabled: boolean;
  sandboxMode: 'host_only' | 'everyone';
}

export function parseCreateRoomPayload(raw: unknown): ParseResult<CreateRoomInput> {
  const r = asUnknownRecord(raw);
  const playerName = cleanStr(r.playerName, 24);
  const password = cleanStr(r.password, 32);
  const sandbox = Boolean(r.sandbox ?? r.sandboxEnabled);
  const sandboxPolicy =
    r.sandboxPolicy === 'host_gm' || r.sandboxMode === 'host_only' ? 'host_gm' : 'open';
  const sandboxMode = r.sandboxMode === 'everyone' || sandboxPolicy === 'open' ? 'everyone' : 'host_only';
  return {
    ok: true,
    data: {
      playerName,
      playerId: cleanStr(r.playerId, 48),
      durationMode: parseDuration(r.durationMode, '90d'),
      difficulty: parseDifficulty(r.difficulty, 'medium'),
      gameMode: parseGameMode(r.gameMode, 'tycoon'),
      victoryGoal: parseVictoryGoal(r.victoryGoal, 'open'),
      password,
      sandbox,
      sandboxPolicy,
      sandboxEnabled: sandbox,
      sandboxMode,
    },
  };
}

export interface JoinRoomInput {
  roomCode: string;
  playerName: string;
  password: string;
  playerId: string;
  authToken: string;
}

export function parseJoinRoomPayload(raw: unknown): ParseResult<JoinRoomInput> {
  const r = asUnknownRecord(raw);
  const roomCode = cleanStr(r.code ?? r.roomCode, 16).toUpperCase();
  if (!roomCode) return { ok: false, error: 'Missing room code' };
  return {
    ok: true,
    data: {
      roomCode,
      playerName: cleanStr(r.playerName, 24),
      password: cleanStr(r.password, 32),
      playerId: cleanStr(r.playerId, 64),
      authToken: cleanStr(r.authToken, 128),
    },
  };
}

export interface RejoinRoomInput {
  roomCode: string;
  playerId: string;
  authToken: string;
}

export function parseRejoinRoomPayload(raw: unknown): ParseResult<RejoinRoomInput> {
  const r = asUnknownRecord(raw);
  const roomCode = cleanStr(r.code ?? r.roomCode, 16).toUpperCase();
  const playerId = cleanStr(r.playerId, 64);
  const authToken = cleanStr(r.authToken, 128);
  if (!roomCode || !playerId || !authToken) {
    return { ok: false, error: 'Missing code, playerId, or authToken' };
  }
  return { ok: true, data: { roomCode, playerId, authToken } };
}

export interface LeaveRoomInput {
  roomCode: string;
  playerId: string;
  authToken: string;
}

export function parseLeaveRoomPayload(raw: unknown): ParseResult<LeaveRoomInput> {
  const r = asUnknownRecord(raw);
  const roomCode = cleanStr(r.code ?? r.roomCode, 16).toUpperCase();
  if (!roomCode) return { ok: false, error: 'Missing room code' };
  return {
    ok: true,
    data: {
      roomCode,
      playerId: cleanStr(r.playerId, 64),
      authToken: cleanStr(r.authToken, 128),
    },
  };
}

export interface SendChatInput {
  roomCode: string;
  playerId: string;
  authToken: string;
  text: string;
}

export function parseSendChatPayload(raw: unknown): ParseResult<SendChatInput> {
  const r = asUnknownRecord(raw);
  const roomCode = cleanStr(r.code ?? r.roomCode, 16).toUpperCase();
  const text = cleanStr(r.text, 200);
  if (!roomCode || !text) return { ok: false, error: 'Missing room code or chat text' };
  return {
    ok: true,
    data: {
      roomCode,
      playerId: cleanStr(r.playerId, 64),
      authToken: cleanStr(r.authToken, 128),
      text,
    },
  };
}

export interface PlayerActionEnvelope {
  roomCode: string;
  playerId: string;
  authToken: string;
  type: string;
  payload: UnknownRecord;
  hasActionSeq: boolean;
  actionSeq: number | null;
}

export function parsePlayerActionEnvelope(raw: unknown): ParseResult<PlayerActionEnvelope> {
  const r = asUnknownRecord(raw);
  const roomCode = cleanStr(r.code ?? r.roomCode, 16).toUpperCase();
  const type = cleanStr(r.type, 48);
  if (!roomCode || !type) {
    return { ok: false, error: 'Missing room code or action type' };
  }
  const rawSeq = r.actionSeq;
  const hasActionSeq = rawSeq !== undefined;
  const actionSeq =
    typeof rawSeq === 'number' && Number.isSafeInteger(rawSeq) && rawSeq > 0 ? rawSeq : null;
  return {
    ok: true,
    data: {
      roomCode,
      playerId: cleanStr(r.playerId, 64),
      authToken: cleanStr(r.authToken, 128),
      type,
      payload: asUnknownRecord(r.payload),
      hasActionSeq,
      actionSeq,
    },
  };
}
