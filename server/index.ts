import crypto from 'crypto';
import express from 'express';
import http from 'http';
import cors from 'cors';
import { Server } from 'socket.io';
import {
  AutoVoteMode,
  CouncilRival,
  CouncilState,
  DifficultyLevel,
  DurationMode,
  ElectionCandidate,
  GameState,
  GlobalMapEvent,
  WholesaleListing,
} from '../src/engine/types';
import {
  advanceDays,
  appendLog,
  buyCommodity,
  checkBankruptcy,
  createInitialState,
  doStreetHustle,
  downgradeCargo,
  downgradeFront,
  dumpCargo,
  gangAction,
  launderMoney,
  payDebt,
  sellCommodity,
  spendCash,
  surrenderGame,
  takeEmergencyLoan,
  upgradeCargo,
  upgradeFront,
} from '../src/engine/turnProcessor';
import {
  ELECTION_WINDOW_SECONDS,
  createInitialCouncil,
  issueGodfatherDecree,
  lobbyRival,
  pickAutoVoteTarget,
  resolveMultiplayerElection,
} from '../src/engine/council';
import {
  breakCD,
  buyBond,
  depositChecking,
  depositOffshore,
  openCD,
  sellBondEarly,
  unlockOffshore,
  withdrawChecking,
  withdrawOffshore,
} from '../src/engine/bank';
import {
  assignAssetGarrison,
  buildAsset,
  collectAssetOutput,
  liquidateAsset,
  setAssetContract,
  setAssetMethod,
  switchAssetCommodity,
  toggleMothballAsset,
  upgradeAsset,
} from '../src/engine/assets';
import {
  buyPrecursors,
  buyWholesaleListing,
  cancelWholesaleListing,
  depositCargoToStash,
  downgradeOrCloseStashHouse,
  hoardMarketToStash,
  openOrUpgradeStashHouse,
  peakDumpStash,
  postWholesaleListing,
  sabotageRivalSupply,
  sellPrecursors,
  setCartelPolicy,
  toggleStashDrip,
  withdrawStashToCargo,
} from '../src/engine/economy';
import {
  SandboxAction,
  SandboxPolicy,
  applySandboxAction,
} from '../src/engine/sandbox';
import { resolveRaidChoice, resolveTrialChoice } from '../src/engine/combat';
import {
  doesCustomsBribeApply,
  generateCityPrices,
  getCustomsBribeCost,
  getEffectiveBrokerTax,
  getHeatEffects,
  getNetWorth,
  isCrossBorderRoute,
} from '../src/engine/market';
import { getParamilitaryCouncilInfluence } from '../src/data/upgrades';
import {
  RoomGovernanceState,
  applyDemoteAdmin,
  applyKickPlayer,
  applyPromoteAdmin,
  applyToggleRoomLock,
  applyTransferHost,
  canSetRoomPassword,
  getPlayerRole,
  isRoomManager,
  normalizeAdminIds,
  normalizeKickedIds,
  pickSuccessorHost,
} from '../src/engine/roomGovernance';
import {
  awardReputation,
  computeTradeProfitRp,
  getReputationEffects,
} from '../src/engine/reputation';
import { recordLedger } from '../src/engine/ledger';
import {
  activateGoDark,
  breakCoverEarly,
  burnFederalDossier,
  executePreemptiveScapegoat,
  isLayingLow,
} from '../src/engine/heatOps';
import {
  buyLawPerk,
  executeBlackmailOfficial,
  executeDirectThreat,
  gatherAgencyIntel,
  isWantedNoFlyActive,
} from '../src/engine/wanted';
import {
  executeFamilyExtort,
  executeFamilyGift,
  getPlayerUnderworldAlignment,
  washUnderworldReputation,
} from '../src/engine/underworld';
import { executeBulkTender, manualRefreshBulkTenders } from '../src/engine/bulkMarket';
import { setCityCartelPolicy } from '../src/engine/monopoly';
import type { BlackmailMode, LawAgencyId, LawPerkId } from '../src/engine/types';
import { CITY_MAP } from '../src/data/cities';
import { COMMODITY_MAP } from '../src/data/commodities';
import { ASSET_BLUEPRINT_MAP, INPUT_CONTRACTS, PRODUCTION_METHODS } from '../src/data/assets';
import { createRoomStore } from './store';

// === Security: CORS Policy ===
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((s) => s.trim().replace(/\/+$/, ''))
  .filter(Boolean);

function isOriginAllowed(origin: string | undefined): boolean {
  // Allow same-origin / non-browser health checks
  if (!origin) return true;
  const cleanOrigin = origin.replace(/\/+$/, '');
  if (ALLOWED_ORIGINS.length > 0) {
    return ALLOWED_ORIGINS.includes(cleanOrigin);
  }
  // Fail-closed in production when ALLOWED_ORIGINS is unset; allow localhost only in non-production dev.
  if (process.env.NODE_ENV !== 'production') {
    try {
      const url = new URL(cleanOrigin);
      if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') return true;
    } catch {
      return false;
    }
  }
  return false;
}

const corsOptions: cors.CorsOptions = {
  origin: (origin, callback) => {
    if (isOriginAllowed(origin)) callback(null, true);
    else callback(new Error('Origin not allowed by CORS'));
  },
  methods: ['GET', 'POST'],
};

const app = express();
// Public read-only status endpoints (/health for Render/monitors, /api/status to avoid adblocker /health filters)
const statusHandler = (_req: express.Request, res: express.Response) => {
  res.json({
    ok: true,
    version: '2.0.0',
    sandboxSupported: true,
    persistence: roomStore.mode,
    corsLocked: ALLOWED_ORIGINS.length > 0,
    activeRooms: Object.keys(rooms).length,
  });
};
app.get('/health', cors(), statusHandler);
app.get('/api/status', cors(), statusHandler);
app.use(cors(corsOptions));

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: (origin, callback) => {
      if (isOriginAllowed(origin)) callback(null, true);
      else callback(new Error('Origin not allowed by CORS'));
    },
    methods: ['GET', 'POST'],
  },
  maxHttpBufferSize: 1e6,
});

// === Security: Per-IP Sliding Window Rate Limiter ===
interface RateBucket {
  timestamps: number[];
  lastHit: number;
}
const rateBuckets = new Map<string, RateBucket>();
const activeSocketsByIp = new Map<string, number>();
const MAX_SOCKETS_PER_IP = 16;
const AUTH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const TOKEN_ROTATION_GRACE_MS = 15_000;
const TRUST_PROXY = process.env.TRUST_PROXY === 'true' || Boolean(process.env.RENDER);
const TRUST_PROXY_HOPS = Math.max(
  1,
  Math.min(5, Math.floor(Number(process.env.TRUST_PROXY_HOPS) || 1))
);

function getClientIp(socket: {
  handshake: { headers: Record<string, unknown>; address?: string };
}): string {
  // S3-07 + P3-03 Security: Respect configured TRUST_PROXY_HOPS when behind Render/CDN reverse proxies
  if (TRUST_PROXY) {
    const xff = socket.handshake.headers['x-forwarded-for'];
    if (typeof xff === 'string' && xff.trim()) {
      const parts = xff
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (parts.length > 0) {
        const idx = Math.max(0, parts.length - TRUST_PROXY_HOPS);
        return parts[idx].slice(0, 64);
      }
    }
  }
  return (socket.handshake.address || 'unknown').slice(0, 64);
}

function hashClientIp(ip: string, salt: string): string {
  return crypto.createHash('sha256').update(`${salt}:${ip}`).digest('hex').slice(0, 32);
}

function allowRate(
  clientKey: string,
  actionKey: string,
  maxHits: number,
  windowMs: number
): boolean {
  const key = `${clientKey}:${actionKey}`;
  const now = Date.now();
  const bucket = rateBuckets.get(key) || { timestamps: [], lastHit: now };
  bucket.timestamps = bucket.timestamps.filter((t) => now - t < windowMs);
  bucket.lastHit = now;
  if (bucket.timestamps.length >= maxHits) {
    rateBuckets.set(key, bucket);
    return false;
  }
  bucket.timestamps.push(now);
  rateBuckets.set(key, bucket);
  return true;
}

function pruneStaleRateBuckets(): void {
  const cutoff = Date.now() - 120_000;
  for (const [key, bucket] of rateBuckets.entries()) {
    if (bucket.lastHit < cutoff) rateBuckets.delete(key);
  }
}

function asRecord(val: unknown): Record<string, any> {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, any>)
    : {};
}

// === Security: Token & Input Validation Helpers ===
function generateAuthToken(): string {
  return crypto.randomBytes(24).toString('hex');
}

function hashAuthToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function tokensMatch(expected: string, provided?: string): boolean {
  if (!expected || !provided || expected.length !== provided.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(provided));
  } catch {
    return false;
  }
}

function verifySlotToken(slot: PlayerSlot, provided?: string): boolean {
  if (typeof provided !== 'string' || !provided) return false;
  const now = Date.now();
  if (slot.authTokenExpiresAt && now > slot.authTokenExpiresAt) return false;
  const providedHash = hashAuthToken(provided);
  if (tokensMatch(slot.authTokenHash, providedHash)) return true;
  // P3-05 Fix: Accept previous rotated token briefly (15s) for in-flight actions so legitimate reconnects never self-kick!
  if (
    slot.prevAuthTokenHash &&
    slot.prevAuthTokenGraceUntil &&
    now <= slot.prevAuthTokenGraceUntil &&
    tokensMatch(slot.prevAuthTokenHash, providedHash)
  ) {
    return true;
  }
  return false;
}

// P3-03 Security: Async scrypt prevents synchronous Event Loop DoS on password hashing/verification!
function hashRoomPasswordAsync(password: string, salt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 32, (err, derived) => {
      if (err) reject(err);
      else resolve(derived.toString('hex'));
    });
  });
}

async function verifyRoomPasswordAsync(room: Room, provided?: string): Promise<boolean> {
  if (!room.passwordHash || !room.passwordSalt) return true;
  if (typeof provided !== 'string' || !provided) return false;
  const candidate = await hashRoomPasswordAsync(provided.trim().slice(0, 32), room.passwordSalt);
  return tokensMatch(room.passwordHash, candidate);
}

function posInt(val: unknown, max: number = 1_000_000_000_000): number | null {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return null;
  const floored = Math.floor(n);
  if (floored <= 0) return null;
  return Math.min(max, floored);
}

function boundedInt(val: unknown, min: number, max: number): number | null {
  const n = Number(val);
  if (!Number.isFinite(n)) return null;
  const floored = Math.floor(n);
  if (floored < min || floored > max) return null;
  return floored;
}

function cleanStr(val: unknown, maxLen: number = 64): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

interface ChatMessage {
  id: string;
  sender: string;
  senderRank?: number;
  text: string;
  time: string;
}

interface PlayerSlot {
  playerId: string;
  authTokenHash: string;
  authTokenExpiresAt: number;
  prevAuthTokenHash?: string;
  prevAuthTokenGraceUntil?: number;
  lastActionSeq?: number;
  lastIpHash?: string;
  socketId: string;
  connected: boolean;
  disconnectedAt: number | null;
  name: string;
  ready: boolean;
  autoVoteMode: AutoVoteMode;
  pendingTravel: { cityId: string; withBribe: boolean } | null;
  inTransit?: { cityId: string; daysLeft: number; withBribe: boolean; paidUpfront?: boolean } | null;
  inCustodyDaysLeft?: number;
  bribedRivals: string[];
  rivalRelations?: Record<string, number>;
  state: GameState;
}

interface Room {
  code: string;
  hostPlayerId: string;
  adminPlayerIds: string[];
  isLocked: boolean;
  passwordSalt: string | null;
  passwordHash: string | null;
  kickedPlayerIds: string[];
  ipBanSalt?: string;
  kickedIpHashes?: string[];
  durationMode: DurationMode;
  difficulty: DifficultyLevel;
  sandbox: boolean;
  sandboxPolicy: SandboxPolicy;
  seed: number;
  prngState: number;
  day: number;
  sharedSaturation: GameState['saturation'];
  sharedThirst: Record<string, Record<string, number>>;
  sharedMarketControl?: GameState['marketControl'];
  sharedWholesaleListings: WholesaleListing[];
  sharedMapEvents: GlobalMapEvent[];
  rivals: CouncilRival[];
  council: CouncilState;
  electionVotes: Record<string, string>;
  electionTimer: ReturnType<typeof setTimeout> | null;
  chatMessages: ChatMessage[];
  players: Record<string, PlayerSlot>;
}

const roomStore = createRoomStore();
const rooms: Record<string, Room> = {};
const MAX_ROOMS = 200;
const MAX_PLAYERS_PER_ROOM = 12;
const DISCONNECT_GRACE_MS = 5 * 60 * 1000;
const VALID_DIFFICULTIES: DifficultyLevel[] = [
  'easy',
  'medium',
  'hard',
  'legendary',
];
const VALID_DURATIONS: DurationMode[] = [
  '30d',
  '90d',
  '180d',
  '1y',
  '5y',
  '10y',
  'endless',
];
const VALID_WHOLESALE_TIERS = new Set(['undercut', 'market', 'premium']);
const VALID_DECREES = new Set(['market_tax', 'bribe_precinct', 'martial_law', 'fbi_tipoff']);

function serializeRoom(room: Room): Omit<Room, 'electionTimer'> {
  const { electionTimer: _ignored, ...rest } = room;
  return rest;
}

function persistRoom(room: Room): void {
  roomStore.scheduleSave(room.code, serializeRoom(room));
}

function removeRoom(code: string): void {
  const room = rooms[code];
  if (room) {
    clearElectionTimer(room);
    delete rooms[code];
  }
  roomStore.deleteRoom(code).catch((err) => {
    console.error(`[Store] Failed to delete room ${code}:`, err);
  });
}



function sanitizeDifficulty(val?: DifficultyLevel): DifficultyLevel {
  return val && VALID_DIFFICULTIES.includes(val) ? val : 'medium';
}

function sanitizeDuration(val?: DurationMode): DurationMode {
  return val && VALID_DURATIONS.includes(val) ? val : '90d';
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = 'BL-';
    for (let i = 0; i < 4; i++) {
      code += chars[crypto.randomInt(0, chars.length)];
    }
    if (!rooms[code]) return code;
  }
  return `BL-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
}

function generateFallbackPlayerId(): string {
  return `pl-${crypto.randomBytes(6).toString('hex')}`;
}

/**
 * Authenticated slot lookup: verifies secret authToken to prevent IDOR impersonation.
 */
function authenticatePlayerSlot(
  room: Room,
  socket: { id: string; rooms: Set<string> },
  playerId?: string,
  authToken?: string
): PlayerSlot | null {
  // P3-05 Security: Require socket to actually be a joined member of this room (blocks silent session hijacking from outside!)
  if (!socket.rooms.has(room.code)) return null;
  const cleanPid = cleanStr(playerId, 48);
  const slot =
    (cleanPid ? room.players[cleanPid] : undefined) ||
    Object.values(room.players).find((p) => p.socketId === socket.id);
  if (!slot) return null;
  if (!verifySlotToken(slot, authToken)) {
    return null;
  }
  if (slot.socketId !== socket.id) return null;
  if (!slot.connected) {
    slot.connected = true;
    slot.disconnectedAt = null;
  }
  return slot;
}

/** P3-04 Fix: Clear Ghost Godfather seat whenever the seated human Godfather leaves, is kicked, or times out! */
function clearGhostGodfather(room: Room, removedPlayerId: string): void {
  if (room.council.godfatherId !== removedPlayerId) return;
  const fallback = room.rivals[0];
  room.council = {
    ...room.council,
    godfatherId: fallback?.id || 'carlo',
    godfatherNameAr: fallback?.nameAr || 'المجلس الانتقالي',
    godfatherNameEn: fallback?.nameEn || 'Interim Commission',
    marketTaxActiveUntil: 0,
  };
}

function getRoomGov(room: Room): RoomGovernanceState {
  return {
    hostPlayerId: room.hostPlayerId,
    adminPlayerIds: normalizeAdminIds(
      room.hostPlayerId,
      room.adminPlayerIds,
      Object.keys(room.players)
    ),
    isLocked: Boolean(room.isLocked),
    hasPassword: Boolean(room.passwordHash),
    kickedPlayerIds: normalizeKickedIds(room.kickedPlayerIds),
  };
}

function applyRoomGov(room: Room, next: RoomGovernanceState): void {
  room.hostPlayerId = next.hostPlayerId;
  room.adminPlayerIds = next.adminPlayerIds;
  room.isLocked = next.isLocked;
  room.kickedPlayerIds = next.kickedPlayerIds;
}

function purgePlayerListings(room: Room, playerId: string): void {
  room.sharedWholesaleListings = (room.sharedWholesaleListings || []).filter(
    (l) => !(l.isHuman && l.sellerId === playerId)
  );
}

function canUseSandbox(room: Room, slot: PlayerSlot): boolean {
  if (!room.sandbox) return false;
  if (room.sandboxPolicy === 'open') return true;
  return isRoomManager(getRoomGov(room), slot.playerId);
}

function clearElectionTimer(room: Room) {
  if (room.electionTimer) {
    clearTimeout(room.electionTimer);
    room.electionTimer = null;
  }
}

function buildElectionCandidates(room: Room): ElectionCandidate[] {
  const humans: ElectionCandidate[] = Object.values(room.players)
    .filter((p) => !p.state.gameOver)
    .map((p) => ({
      id: p.playerId,
      nameAr: p.name,
      nameEn: p.name,
      isHuman: true,
      netWorth: getNetWorth(p.state, p.playerId),
      influence: Math.max(
        5,
        15 +
          p.state.frontLevel * 10 +
          getReputationEffects(p.state, p.playerId).councilInfluenceBonus +
          getParamilitaryCouncilInfluence(p.state.gang)
      ),
    }));

  const bots: ElectionCandidate[] = room.rivals.map((r) => ({
    id: r.id,
    nameAr: r.nameAr,
    nameEn: r.nameEn,
    isHuman: false,
    netWorth: r.netWorth,
    influence: r.influence,
  }));

  return [...humans, ...bots];
}

function armElectionDeadlineTimer(room: Room, delayMs: number) {
  clearElectionTimer(room);
  room.electionTimer = setTimeout(() => {
    room.electionTimer = null;
    if (!rooms[room.code] || !room.council.electionPending) return;
    const stillActive = Object.values(room.players).filter((p) => !p.state.gameOver);
    const ids = (room.council.candidates || buildElectionCandidates(room)).map(
      (c) => c.id
    );
    for (const p of stillActive) {
      if (!room.electionVotes[p.playerId]) {
        room.electionVotes[p.playerId] = pickAutoVoteTarget(
          ids,
          p.playerId,
          p.autoVoteMode === 'random' ? 'random' : 'self',
          room.prngState ^ room.day
        );
      }
    }
    checkAndFinalizeSharedElection(room, true);
    persistRoom(room);
    broadcastRoom(room);
  }, Math.max(250, delayMs));
}

function startSharedElection(room: Room) {
  clearElectionTimer(room);
  room.council.electionPending = true;
  room.council.candidates = buildElectionCandidates(room);
  room.council.electionDeadlineTs = Date.now() + ELECTION_WINDOW_SECONDS * 1000;
  room.electionVotes = {};

  const allCandidateIds = room.council.candidates.map((c) => c.id);
  const activePlayers = Object.values(room.players).filter((p) => !p.state.gameOver);

  for (const p of activePlayers) {
    p.state = appendLog(
      p.state,
      'info',
      `حان موعد انتخابات مجلس العرّاب الشهرية (${ELECTION_WINDOW_SECONDS} ثوانٍ للتصويت)!`,
      `Monthly Shared Godfather Election (${ELECTION_WINDOW_SECONDS}s window)!`
    );
    if (p.autoVoteMode !== 'manual') {
      room.electionVotes[p.playerId] = pickAutoVoteTarget(
        allCandidateIds,
        p.playerId,
        p.autoVoteMode,
        room.prngState ^ room.day
      );
    }
  }

  if (checkAndFinalizeSharedElection(room, false)) {
    return;
  }

  armElectionDeadlineTimer(room, ELECTION_WINDOW_SECONDS * 1000 + 250);
}

function syncSharedEconomyToPlayers(room: Room) {
  for (const p of Object.values(room.players)) {
    p.state = {
      ...p.state,
      saturation: room.sharedSaturation,
      thirst: room.sharedThirst,
      ...(room.sharedMarketControl ? { marketControl: room.sharedMarketControl } : {}),
      wholesaleListings: room.sharedWholesaleListings,
      mapEvents: room.sharedMapEvents || [],
    };
  }
}

/**
 * S3-02 [P0] Fix: Propagate same-city stock & demand consumption across co-located human players
 * so N players in the same city cannot buy N× the city's daily street supply!
 */
function syncCityMarketDeltaToOthers(
  room: Room,
  actorId: string,
  cityId: string,
  commodityId: string,
  stockConsumed: number,
  demandConsumed: number
) {
  if (stockConsumed <= 0 && demandConsumed <= 0) return;
  for (const other of Object.values(room.players)) {
    if (other.playerId === actorId || other.state.cityId !== cityId) continue;
    const entry = other.state.prices?.[commodityId];
    if (!entry) continue;
    other.state = {
      ...other.state,
      prices: {
        ...other.state.prices,
        [commodityId]: {
          ...entry,
          stock: Math.max(0, (entry.stock ?? 0) - stockConsumed),
          demand: Math.max(0, (entry.demand ?? 0) - demandConsumed),
        },
      },
    };
  }
}

function syncRoomCouncilToPlayers(room: Room) {
  const daysToElection = Math.max(0, room.council.nextElectionDay - room.day);
  const cooldownRemaining = Math.max(0, room.council.decreeCooldownUntil - room.day);
  const marketTaxRemaining = Math.max(0, room.council.marketTaxActiveUntil - room.day);

  for (const p of Object.values(room.players)) {
    p.state = {
      ...p.state,
      saturation: room.sharedSaturation,
      thirst: room.sharedThirst,
      ...(room.sharedMarketControl ? { marketControl: room.sharedMarketControl } : {}),
      wholesaleListings: room.sharedWholesaleListings,
      mapEvents: room.sharedMapEvents || [],
      council: {
        ...room.council,
        autoVoteMode: p.autoVoteMode,
        nextElectionDay: p.state.day + daysToElection,
        decreeCooldownUntil: p.state.day + cooldownRemaining,
        marketTaxActiveUntil:
          marketTaxRemaining > 0 ? p.state.day + marketTaxRemaining : 0,
      },
      rivals: room.rivals.map((r) => ({
        ...r,
        relation:
          p.rivalRelations && typeof p.rivalRelations[r.id] === 'number'
            ? p.rivalRelations[r.id]
            : r.relation,
        bribedForElection: p.bribedRivals.includes(r.id),
      })),
    };
  }
}

function broadcastRoom(room: Room) {
  const allPlayers = Object.values(room.players);
  const activePlayers = allPlayers.filter((p) => !p.state.gameOver);

  const gov = getRoomGov(room);
  const baseLeaderboard = allPlayers.map((p) => {
    const repFx = getReputationEffects(p.state, p.playerId);
    return {
      socketId: p.playerId,
      name: p.connected ? p.name : `${p.name} (Offline)`,
      role: getPlayerRole(gov, p.playerId),
      ready: p.ready,
      gameOver: p.state.gameOver,
      cityId: p.state.cityId,
      netWorth: getNetWorth(p.state, p.playerId),
      rank: repFx.rank,
      isSnitch: repFx.isSnitch,
      pendingCity: p.inTransit?.cityId ?? p.pendingTravel?.cityId ?? null,
    };
  });

  const votedPlayerIds = activePlayers
    .filter((p) => Boolean(room.electionVotes[p.playerId]))
    .map((p) => p.playerId);

  const pendingPlayers = activePlayers.filter(
    (p) => !room.electionVotes[p.playerId]
  );

  const electionStatus = {
    pending: room.council.electionPending,
    votedPlayerIds,
    totalHumans: activePlayers.length,
    pendingNames: pendingPlayers.map((p) => p.name),
    disconnectedPendingNames: pendingPlayers
      .filter((p) => !p.connected)
      .map((p) => p.name),
    deadlineTs: room.council.electionDeadlineTs ?? null,
  };

  for (const p of allPlayers) {
    if (!p.connected) continue;
    // SRV-07: Redact rivals' queued pendingCity so secret travel destinations are never leaked pre-turn
    const playerLeaderboard = baseLeaderboard.map((entry) =>
      entry.socketId === p.playerId ? entry : { ...entry, pendingCity: null }
    );
    io.to(p.socketId).emit('room_update', {
      code: room.code,
      hostPlayerId: gov.hostPlayerId,
      adminPlayerIds: gov.adminPlayerIds,
      isLocked: gov.isLocked,
      hasPassword: gov.hasPassword,
      difficulty: room.difficulty,
      sandbox: room.sandbox,
      sandboxPolicy: room.sandboxPolicy,
      day: room.day,
      myPlayerId: p.playerId,
      myName: p.name,
      leaderboard: playerLeaderboard,
      chatMessages: room.chatMessages,
      // P3-07 + S3-03 Security: Redact prngState/seed on non-sandbox rooms AND strip rival human origAvgCost from wholesaleListings!
      myState: (() => {
        const redactedLots = (p.state.wholesaleListings || []).map((l) =>
          l.isHuman && l.sellerId !== p.playerId ? { ...l, origAvgCost: undefined } : l
        );
        return room.sandbox
          ? { ...p.state, wholesaleListings: redactedLots }
          : { ...p.state, prngState: 0, seed: 0, wholesaleListings: redactedLots };
      })(),
      myReady: p.ready,
      myInTransitOrCustody:
        Boolean(p.inTransit) || (p.inCustodyDaysLeft ?? 0) > 0,
      myPendingTravel: p.inTransit
        ? { cityId: p.inTransit.cityId, withBribe: p.inTransit.withBribe }
        : p.pendingTravel,
      myVoteSubmitted: Boolean(room.electionVotes[p.playerId]),
      electionStatus,
    });
  }
}

function checkAndFinalizeSharedElection(
  room: Room,
  skipDisconnected: boolean = false
): boolean {
  if (!room.council.electionPending) return false;
  const activePlayers = Object.values(room.players).filter((p) => !p.state.gameOver);
  if (activePlayers.length === 0) {
    clearElectionTimer(room);
    room.council.electionPending = false;
    room.council.electionDeadlineTs = null;
    room.electionVotes = {};
    syncRoomCouncilToPlayers(room);
    return true;
  }

  const requiredVoters = skipDisconnected
    ? activePlayers.filter((p) => p.connected)
    : activePlayers;

  if (requiredVoters.length === 0) return false;

  const everyoneVoted = requiredVoters.every((p) =>
    Boolean(room.electionVotes[p.playerId])
  );
  if (!everyoneVoted) return false;

  clearElectionTimer(room);

  const humanPlayers = activePlayers.map((p) => ({
    socketId: p.playerId,
    name: p.name,
    netWorth: getNetWorth(p.state, p.playerId),
    frontLevel: p.state.frontLevel,
    bribedRivalIds: p.bribedRivals,
    reputationBonus: getReputationEffects(p.state, p.playerId).councilInfluenceBonus,
    paramilitaryBonus: getParamilitaryCouncilInfluence(p.state.gang),
    underworldWeightMult: getPlayerUnderworldAlignment(p.state).councilWeightMult,
  }));

  const res = resolveMultiplayerElection(
    room.rivals,
    room.council,
    room.day,
    humanPlayers,
    room.electionVotes,
    room.prngState
  );

  room.rivals = res.nextRivals;
  room.council = res.nextCouncil;
  room.prngState = res.nextPrng;
  room.electionVotes = {};

  for (const p of Object.values(room.players)) {
    p.bribedRivals = [];
    p.state = appendLog(
      p.state,
      room.council.godfatherId === p.playerId ? 'success' : 'rival',
      `نتيجة الانتخابات: ${room.council.lastElectionSummaryAr}`,
      `Election Result: ${room.council.lastElectionSummaryEn}`
    );
    if (room.council.godfatherId === p.playerId) {
      p.state = awardReputation(
        p.state,
        120,
        'الفوز بانتخابات مجلس العرّاب المشتركة!',
        'Won the Shared Godfather Council Election!',
        { actorId: p.playerId }
      );
      p.state = awardReputation(
        p.state,
        100,
        'إنجاز: تنصيبك عرّابًا للمرة الأولى',
        'Milestone: First Godfather Election Victory',
        { milestoneKey: 'first_godfather', actorId: p.playerId }
      );
    }
  }

  syncRoomCouncilToPlayers(room);
  return true;
}

function tryAdvanceRoomTurn(room: Room, force: boolean = false): boolean {
  const activePlayers = Object.values(room.players).filter(
    (p) => !p.state.gameOver
  );
  const anyBlockedByCrisis = activePlayers.some(
    (p) => Boolean(p.state.activeRaid) || Boolean(p.state.activeTrial)
  );
  const everyoneReady =
    activePlayers.length > 0 &&
    !room.council.electionPending &&
    !anyBlockedByCrisis &&
    (force || activePlayers.every((p) => p.ready));

  if (!everyoneReady) return false;

  room.day += 1;

  for (let idx = 0; idx < activePlayers.length; idx++) {
    const p = activePlayers[idx];
    let arriveCityId: string | undefined;
    let arriveWithBribe = false;
    let skipTravelCost = false;
    let isExternalTransitOrCustody = false;

    // S0.4: Synchronized 1-day-per-turn custody / prison sentence (keeps ALL players locked on room.day!)
    if ((p.inCustodyDaysLeft ?? 0) > 0) {
      isExternalTransitOrCustody = true;
      p.inCustodyDaysLeft = Math.max(0, (p.inCustodyDaysLeft ?? 0) - 1);
      if (p.inCustodyDaysLeft === 0) {
        p.state = appendLog(
          p.state,
          'info',
          'انتهت مدة الاحتجاز/السفر الطارئ — عدت للتحرك بحرية الآن.',
          'Custody / emergency transit completed — you are free to act again.'
        );
      }
    } else if (p.inTransit) {
      const rem = p.inTransit.daysLeft - 1;
      if (rem <= 0) {
        arriveCityId = p.inTransit.cityId;
        arriveWithBribe = p.inTransit.withBribe;
        skipTravelCost = Boolean(p.inTransit.paidUpfront);
        p.inTransit = null;
      } else {
        isExternalTransitOrCustody = true;
        p.inTransit = { ...p.inTransit, daysLeft: rem };
      }
    } else if (p.pendingTravel) {
      const dest = CITY_MAP[p.pendingTravel.cityId];
      const tDays = Math.max(1, dest?.travelDays ?? 1);
      const nw = getNetWorth(p.state, p.playerId);
      const crossBorder = dest ? isCrossBorderRoute(p.state.cityId, dest.id) : false;
      const bribeApp = Boolean(
        dest && p.pendingTravel.withBribe && doesCustomsBribeApply(p.state, dest.id)
      );
      const bribeCost = dest && bribeApp ? getCustomsBribeCost(p.state, dest.id) : 0;
      const upfrontFare = dest ? dest.travelCost + bribeCost : 0;
      const availFunds = p.state.dirtyCash + p.state.cleanCash + p.state.bank.checking;
      const blockedByNoFly =
        crossBorder &&
        (getHeatEffects(p.state.heat).internationalBlocked || isWantedNoFlyActive(p.state)) &&
        !p.state.gang.hasFakePassport &&
        !bribeApp;
      const travelStillValid = Boolean(
        dest &&
          dest.id !== p.state.cityId &&
          !isLayingLow(p.state) &&
          (dest.unlockMinNetWorth <= 0 || nw >= dest.unlockMinNetWorth) &&
          !blockedByNoFly &&
          availFunds >= upfrontFare
      );

      if (!travelStillValid) {
        p.state = appendLog(
          p.state,
          'warn',
          'تم إلغاء السفر المحجوز بسبب تغيّر الرصيد أو حالة الحظر قبل انتهاء الدور.',
          'Queued travel was cancelled due to changed funds or travel restrictions before turn end.'
        );
      } else if (tDays <= 1 && dest) {
        arriveCityId = dest.id;
        arriveWithBribe = bribeApp;
      } else if (dest) {
        const paidUpfront = upfrontFare > 0 ? spendCash(p.state, upfrontFare, true) : p.state;
        if (paidUpfront) {
          p.state = paidUpfront;
          isExternalTransitOrCustody = true;
          p.inTransit = {
            cityId: dest.id,
            daysLeft: tDays - 1,
            withBribe: bribeApp,
            paidUpfront: true,
          };
          if (upfrontFare > 0) {
            p.state = recordLedger(
              p.state,
              {
                category: 'empire',
                kind: 'travel',
                cityId: dest.id,
                cashDelta: -upfrontFare,
                titleAr: `سفر إلى ${dest.nameAr}${bribeCost > 0 ? ' (برشوة جمارك)' : ''}`,
                titleEn: `Traveled to ${dest.nameEn}${bribeCost > 0 ? ' (Customs Bribed)' : ''}`,
                detailAr: `تذكرة $${dest.travelCost.toLocaleString()}${bribeCost > 0 ? ` • رشوة جمارك $${bribeCost.toLocaleString()}` : ''}`,
                detailEn: `Ticket $${dest.travelCost.toLocaleString()}${bribeCost > 0 ? ` • Customs bribe $${bribeCost.toLocaleString()}` : ''}`,
                severity: 'neutral',
              },
              bribeCost > 0 ? { totalFinesAndBribes: bribeCost } : undefined
            );
          }
          p.state = appendLog(
            p.state,
            'info',
            `انطلقت رحلتك إلى ${dest.nameAr} (خصم $${upfrontFare.toLocaleString()} مقدمًا • الوصول بعد ${tDays - 1} يوم).`,
            `Departed toward ${dest.nameEn} ($${upfrontFare.toLocaleString()} paid upfront • arriving in ${tDays - 1}d).`
          );
        }
      }
    }

    p.state.saturation = room.sharedSaturation;
    p.state.thirst = room.sharedThirst;
    if (room.sharedMarketControl) {
      p.state.marketControl = room.sharedMarketControl;
    }
    p.state.wholesaleListings = room.sharedWholesaleListings;
    p.state.mapEvents = room.sharedMapEvents || [];
    p.state.council = {
      ...room.council,
      autoVoteMode: p.autoVoteMode,
      nextElectionDay: 999999,
      electionPending: false,
    };

    // Every player advances EXACTLY 1 day per room turn; only idx === 0 runs shared world ticks
    p.state = advanceDays(
      p.state,
      1,
      arriveCityId,
      arriveWithBribe,
      p.playerId,
      idx === 0,
      skipTravelCost,
      isExternalTransitOrCustody
    );

    room.sharedSaturation = p.state.saturation;
    room.sharedThirst = p.state.thirst || room.sharedThirst;
    if (p.state.marketControl) {
      room.sharedMarketControl = p.state.marketControl;
    }
    room.sharedWholesaleListings = p.state.wholesaleListings || [];
    if (idx === 0) {
      room.sharedMapEvents = p.state.mapEvents || [];
    }
    p.pendingTravel = null;
    if (p.state.gameOver) {
      p.inTransit = null;
      p.inCustodyDaysLeft = 0;
      p.ready = false;
      purgePlayerListings(room, p.playerId);
      clearGhostGodfather(room, p.playerId);
    } else if (p.state.activeRaid || p.state.activeTrial) {
      p.ready = false;
    } else {
      p.ready = Boolean(p.inTransit) || (p.inCustodyDaysLeft ?? 0) > 0;
    }
  }

  if (activePlayers[0]) {
    const prevRelById = new Map(room.rivals.map((r) => [r.id, r.relation]));
    room.rivals = activePlayers[0].state.rivals.map((r) => ({
      ...r,
      relation: prevRelById.get(r.id) ?? r.relation,
      bribedForElection: false,
    }));
    // ENG-35: Mirror today's room-wide Arbitrage Magnet pager alerts to all other players in the room
    const todayMagnetLogs = activePlayers[0].state.pagerLog.filter(
      (m) => m.day === activePlayers[0].state.day && m.textEn.startsWith('Arbitrage Magnet!')
    );
    if (todayMagnetLogs.length > 0) {
      for (let i = 1; i < activePlayers.length; i++) {
        for (const ml of todayMagnetLogs) {
          activePlayers[i].state = appendLog(
            activePlayers[i].state,
            ml.type,
            ml.textAr,
            ml.textEn
          );
        }
      }
    }
  }

  const humanGodfather = room.players[room.council.godfatherId];
  const alreadyPaidInIdx0 = activePlayers[0]?.playerId === room.council.godfatherId;
  if (
    humanGodfather &&
    !alreadyPaidInIdx0 &&
    !humanGodfather.state.gameOver &&
    room.day <= room.council.marketTaxActiveUntil
  ) {
    const totalRivalWealth = room.rivals.reduce((sum, r) => sum + r.netWorth, 0);
    const tribute = Math.min(25000, Math.round(totalRivalWealth * 0.008));
    humanGodfather.state = recordLedger(
      {
        ...humanGodfather.state,
        dirtyCash: humanGodfather.state.dirtyCash + tribute,
      },
      {
        category: 'empire',
        kind: 'council_tribute',
        cityId: humanGodfather.state.cityId,
        cashDelta: tribute,
        titleAr: `إتاوة العرّاب اليومية (+$${tribute.toLocaleString()})`,
        titleEn: `Daily Godfather Tribute (+$${tribute.toLocaleString()})`,
        detailAr: 'عائد إتاوة السوق من المنافسين',
        detailEn: 'Market Tax tribute from rival syndicates',
        severity: 'positive',
      },
      { totalPassiveIncome: tribute }
    );
  }

  const stillActive = Object.values(room.players).filter((p) => !p.state.gameOver);
  if (
    stillActive.length > 0 &&
    room.day >= room.council.nextElectionDay &&
    !room.council.electionPending
  ) {
    startSharedElection(room);
  }

  syncRoomCouncilToPlayers(room);
  return true;
}

setInterval(() => {
  pruneStaleRateBuckets();
  const now = Date.now();
  for (const [code, room] of Object.entries(rooms)) {
    let changed = false;
    for (const [pid, slot] of Object.entries(room.players)) {
      if (
        !slot.connected &&
        slot.disconnectedAt !== null &&
        now - slot.disconnectedAt > DISCONNECT_GRACE_MS
      ) {
        delete room.players[pid];
        delete room.electionVotes[pid];
        purgePlayerListings(room, pid);
        clearGhostGodfather(room, pid);
        changed = true;
      }
    }

    const remainingIds = Object.keys(room.players);
    if (remainingIds.length === 0) {
      removeRoom(code);
      continue;
    }

    if (changed) {
      if (!room.players[room.hostPlayerId]) {
        room.hostPlayerId = pickSuccessorHost(
          getRoomGov(room),
          Object.values(room.players).map((pl) => ({
            playerId: pl.playerId,
            connected: pl.connected,
          }))
        );
      }
      room.adminPlayerIds = normalizeAdminIds(room.hostPlayerId, room.adminPlayerIds, remainingIds);
      syncSharedEconomyToPlayers(room);
      if (room.council.electionPending) {
        room.council.candidates = buildElectionCandidates(room);
        checkAndFinalizeSharedElection(room);
      }
      tryAdvanceRoomTurn(room);
      persistRoom(room);
      broadcastRoom(room);
    }
  }
}, 30_000);

io.on('connection', (socket) => {
  const clientIp = getClientIp(socket);
  if (!allowRate(clientIp, 'connect', 45, 60_000)) {
    socket.emit('room_error', 'محاولات اتصال كثيرة جدًا / Too many connection attempts');
    socket.disconnect(true);
    return;
  }
  const ipCount = (activeSocketsByIp.get(clientIp) ?? 0) + 1;
  if (ipCount > MAX_SOCKETS_PER_IP) {
    socket.emit('room_error', 'اتصالات كثيرة جدًا من نفس العنوان / Too many concurrent connections');
    socket.disconnect(true);
    return;
  }
  activeSocketsByIp.set(clientIp, ipCount);
  console.log(`[+] Connected: ${socket.id}`);

  socket.on('create_room', async (raw: unknown) => {
      try {
        const {
          playerName,
          durationMode,
          difficulty,
          sandbox,
          sandboxPolicy,
          playerId,
          password,
        } = asRecord(raw);
        if (!allowRate(clientIp, 'create_room', 5, 60_000)) {
          socket.emit('room_error', 'طلبات كثيرة جدًا، حاول بعد لحظة / Too many requests');
          return;
        }
        if (Object.keys(rooms).length >= MAX_ROOMS) {
          socket.emit('room_error', 'السيرفر ممتلئ حاليًا / Server room limit reached');
          return;
        }

        const cleanName = cleanStr(playerName, 24);
        if (!cleanName) {
          socket.emit('room_error', 'يجب إدخال اسم مستعار / Nickname is required');
          return;
        }

        const pid = cleanStr(playerId, 48) || generateFallbackPlayerId();
        const authToken = generateAuthToken();
        // S3-04 Fix: Cryptographically random 31-bit room seed instead of predictable Date.now() % 1e6
        const seed = crypto.randomInt(1, 2_147_483_647);
        const roomDiff = sanitizeDifficulty(difficulty);
        const roomDur = sanitizeDuration(durationMode);
        const initial = createInitialState(roomDur, seed, roomDiff);

        const cleanPassword = cleanStr(password, 32);
        const passwordSalt = cleanPassword ? crypto.randomBytes(16).toString('hex') : null;
        const passwordHash =
          cleanPassword && passwordSalt ? await hashRoomPasswordAsync(cleanPassword, passwordSalt) : null;

        // S3-01 [P0] Re-verify room limit & socket liveness AFTER async scrypt to close TOCTOU race!
        if (!socket.connected) return;
        if (Object.keys(rooms).length >= MAX_ROOMS) {
          socket.emit('room_error', 'السيرفر ممتلئ حاليًا / Server room limit reached');
          return;
        }
        const code = generateRoomCode();
        const ipBanSalt = crypto.randomBytes(12).toString('hex');

        const room: Room = {
          code,
          hostPlayerId: pid,
          adminPlayerIds: [],
          isLocked: false,
          passwordSalt,
          passwordHash,
          kickedPlayerIds: [],
          ipBanSalt,
          kickedIpHashes: [],
          durationMode: roomDur,
          difficulty: roomDiff,
          sandbox: Boolean(sandbox),
          sandboxPolicy: sandboxPolicy === 'host_gm' ? 'host_gm' : 'open',
          seed,
          prngState: initial.prngState,
          day: 1,
          sharedSaturation: initial.saturation,
          sharedThirst: initial.thirst || {},
          sharedMarketControl: initial.marketControl,
          sharedWholesaleListings: initial.wholesaleListings || [],
          sharedMapEvents: initial.mapEvents || [],
          rivals: initial.rivals,
          council: createInitialCouncil(),
          electionVotes: {},
          electionTimer: null,
          chatMessages: [],
          players: {
            [pid]: {
              playerId: pid,
              authTokenHash: hashAuthToken(authToken),
              authTokenExpiresAt: Date.now() + AUTH_TOKEN_TTL_MS,
              lastActionSeq: 0,
              lastIpHash: hashClientIp(clientIp, ipBanSalt),
              socketId: socket.id,
              connected: true,
              disconnectedAt: null,
              name: cleanName,
              ready: false,
              autoVoteMode: 'manual',
              pendingTravel: null,
              bribedRivals: [],
              rivalRelations: Object.fromEntries(initial.rivals.map((r) => [r.id, r.relation])),
              state: initial,
            },
          },
        };

        syncRoomCouncilToPlayers(room);
        rooms[code] = room;
        persistRoom(room);
        socket.join(code);
        socket.emit('session_auth', { code, playerId: pid, authToken });
        broadcastRoom(room);
      } catch (err) {
        console.error('[Server] create_room error:', err);
        socket.emit('room_error', 'تعذّر إنشاء الغرفة / Failed to create room');
      }
    }
  );

  socket.on('join_room', async (raw: unknown) => {
      try {
        const { code, playerName, playerId, authToken, password } = asRecord(raw);
        if (!allowRate(clientIp, 'join_room', 20, 60_000)) {
          socket.emit('room_error', 'طلبات كثيرة جدًا / Too many join attempts');
          return;
        }

        const cleanName = cleanStr(playerName, 24);
        if (!cleanName) {
          socket.emit('room_error', 'يجب إدخال اسم مستعار / Nickname is required');
          return;
        }

        const cleanCode = cleanStr(code, 12).toUpperCase();
        const room = rooms[cleanCode];
        if (!room) {
          socket.emit('room_error', 'الغرفة غير موجودة / Room not found');
          return;
        }

        let pid = cleanStr(playerId, 48) || generateFallbackPlayerId();

        if (room.players[pid]) {
          const existing = room.players[pid];
          if (verifySlotToken(existing, typeof authToken === 'string' ? authToken : undefined)) {
            const nameTakenByOther = Object.values(room.players).some(
              (pl) => pl.playerId !== pid && pl.name.toLowerCase() === cleanName.toLowerCase()
            );
            const rotatedToken = generateAuthToken();
            existing.prevAuthTokenHash = existing.authTokenHash;
            existing.prevAuthTokenGraceUntil = Date.now() + TOKEN_ROTATION_GRACE_MS;
            existing.authTokenHash = hashAuthToken(rotatedToken);
            existing.authTokenExpiresAt = Date.now() + AUTH_TOKEN_TTL_MS;
            if (existing.socketId && existing.socketId !== socket.id) {
              io.sockets.sockets.get(existing.socketId)?.leave(cleanCode);
            }
            existing.socketId = socket.id;
            existing.connected = true;
            existing.disconnectedAt = null;
            if (!nameTakenByOther) existing.name = cleanName;
            socket.join(cleanCode);
            socket.emit('session_auth', { code: cleanCode, playerId: pid, authToken: rotatedToken });
            syncRoomCouncilToPlayers(room);
            persistRoom(room);
            broadcastRoom(room);
            return;
          }
          // Prevent taking over an existing playerId without valid token
          pid = generateFallbackPlayerId();
        }

        const ipSalt = room.ipBanSalt || room.code;
        const joinerIpHash = hashClientIp(clientIp, ipSalt);
        if (
          (room.kickedPlayerIds || []).includes(pid) ||
          (room.kickedIpHashes || []).includes(joinerIpHash)
        ) {
          socket.emit('room_error', 'تم طردك من هذه الغرفة / You were kicked from this room');
          return;
        }
        if (room.isLocked) {
          socket.emit('room_error', 'الغرفة مغلقة ولا تقبل لاعبين جدد / Room is locked');
          return;
        }
        if (
          Object.values(room.players).some(
            (pl) => pl.name.toLowerCase() === cleanName.toLowerCase()
          )
        ) {
          socket.emit('room_error', 'هذا الاسم مستخدم بالفعل في الغرفة / Nickname is already taken in this room');
          return;
        }
        if (!(await verifyRoomPasswordAsync(room, typeof password === 'string' ? password : undefined))) {
          socket.emit('room_error', 'كلمة سر الغرفة غير صحيحة / Incorrect room password');
          return;
        }

        // S3-01 [P0] Re-verify room existence, lock, ban, nickname uniqueness & player cap AFTER async scrypt!
        if (!socket.connected || rooms[cleanCode] !== room) {
          socket.emit('room_error', 'الغرفة غير موجودة / Room not found');
          return;
        }
        if (
          (room.kickedPlayerIds || []).includes(pid) ||
          (room.kickedIpHashes || []).includes(joinerIpHash)
        ) {
          socket.emit('room_error', 'تم طردك من هذه الغرفة / You were kicked from this room');
          return;
        }
        if (room.isLocked) {
          socket.emit('room_error', 'الغرفة مغلقة ولا تقبل لاعبين جدد / Room is locked');
          return;
        }
        if (
          Object.values(room.players).some(
            (pl) => pl.name.toLowerCase() === cleanName.toLowerCase()
          )
        ) {
          socket.emit('room_error', 'هذا الاسم مستخدم بالفعل في الغرفة / Nickname is already taken in this room');
          return;
        }
        if (room.players[pid]) {
          pid = generateFallbackPlayerId();
        }
        if (Object.keys(room.players).length >= MAX_PLAYERS_PER_ROOM) {
          socket.emit('room_error', 'الغرفة ممتلئة / Room is full');
          return;
        }

        const initial = createInitialState(
          room.durationMode,
          room.seed + Object.keys(room.players).length * 17,
          room.difficulty
        );
        initial.day = room.day;
        initial.saturation = room.sharedSaturation;
        initial.thirst = room.sharedThirst;
        if (room.sharedMarketControl) {
          initial.marketControl = room.sharedMarketControl;
        }
        initial.wholesaleListings = room.sharedWholesaleListings;
        initial.mapEvents = room.sharedMapEvents || [];
        if (room.day > 1) {
          const liveGen = generateCityPrices(
            initial.cityId,
            room.sharedSaturation,
            null,
            initial.prngState,
            room.difficulty,
            false,
            room.sharedThirst,
            room.sharedMapEvents || [],
            initial.gang,
            initial.reputation?.rank ?? 1
          );
          initial.prices = liveGen.prices;
          initial.prngState = liveGen.nextPrng;
        }

        const newAuthToken = generateAuthToken();
        room.players[pid] = {
          playerId: pid,
          authTokenHash: hashAuthToken(newAuthToken),
          authTokenExpiresAt: Date.now() + AUTH_TOKEN_TTL_MS,
          lastActionSeq: 0,
          lastIpHash: joinerIpHash,
          socketId: socket.id,
          connected: true,
          disconnectedAt: null,
          name: cleanName,
          ready: false,
          autoVoteMode: 'manual',
          pendingTravel: null,
          inTransit: null,
          bribedRivals: [],
          rivalRelations: Object.fromEntries(room.rivals.map((r) => [r.id, r.relation])),
          state: initial,
        };

        if (room.council.electionPending) {
          room.council.candidates = buildElectionCandidates(room);
        }
        syncRoomCouncilToPlayers(room);
        persistRoom(room);

        socket.join(cleanCode);
        socket.emit('session_auth', { code: cleanCode, playerId: pid, authToken: newAuthToken });
        broadcastRoom(room);
      } catch (err) {
        console.error('[Server] join_room error:', err);
        socket.emit('room_error', 'تعذّر الانضمام للغرفة / Failed to join room');
      }
    }
  );

  socket.on('rejoin_room', (raw: unknown) => {
      const { code, playerId, authToken } = asRecord(raw);
      if (!allowRate(clientIp, 'rejoin_room', 12, 60_000)) return;
      const cleanCode = cleanStr(code, 12).toUpperCase();
      const room = rooms[cleanCode];
      const slot = room?.players[cleanStr(playerId, 48)];
      if (!room || !slot || !verifySlotToken(slot, typeof authToken === 'string' ? authToken : undefined)) {
        socket.emit('room_error', 'انتهت صلاحية الجلسة أو الغرفة / Session or room expired');
        return;
      }

      const rotatedToken = generateAuthToken();
      slot.prevAuthTokenHash = slot.authTokenHash;
      slot.prevAuthTokenGraceUntil = Date.now() + TOKEN_ROTATION_GRACE_MS;
      slot.authTokenHash = hashAuthToken(rotatedToken);
      slot.authTokenExpiresAt = Date.now() + AUTH_TOKEN_TTL_MS;
      if (slot.socketId && slot.socketId !== socket.id) {
        io.sockets.sockets.get(slot.socketId)?.leave(cleanCode);
      }
      slot.socketId = socket.id;
      slot.connected = true;
      slot.disconnectedAt = null;
      socket.join(cleanCode);
      socket.emit('session_auth', { code: cleanCode, playerId: slot.playerId, authToken: rotatedToken });
      syncRoomCouncilToPlayers(room);
      persistRoom(room);
      broadcastRoom(room);
    }
  );

  socket.on('leave_room', (raw: unknown) => {
      const { code, playerId, authToken } = asRecord(raw);
      if (!allowRate(clientIp, 'leave_room', 10, 60_000)) return;
      const cleanCode = cleanStr(code, 12).toUpperCase();
      const room = rooms[cleanCode];
      if (!room) return;

      const slot = authenticatePlayerSlot(room, socket, playerId, authToken);
      if (!slot) return;

      delete room.players[slot.playerId];
      delete room.electionVotes[slot.playerId];
      clearGhostGodfather(room, slot.playerId);
      room.sharedWholesaleListings = room.sharedWholesaleListings.filter(
        (l) => !(l.isHuman && l.sellerId === slot.playerId)
      );
      socket.leave(cleanCode);

      const remainingIds = Object.keys(room.players);
      if (remainingIds.length === 0) {
        removeRoom(cleanCode);
        return;
      }
      syncSharedEconomyToPlayers(room);

      if (room.hostPlayerId === slot.playerId) {
        room.hostPlayerId = pickSuccessorHost(
          getRoomGov(room),
          Object.values(room.players).map((pl) => ({
            playerId: pl.playerId,
            connected: pl.connected,
          }))
        );
      }
      room.adminPlayerIds = normalizeAdminIds(room.hostPlayerId, room.adminPlayerIds, remainingIds);

      if (room.council.electionPending) {
        room.council.candidates = buildElectionCandidates(room);
        checkAndFinalizeSharedElection(room);
      }
      tryAdvanceRoomTurn(room);
      syncRoomCouncilToPlayers(room);
      persistRoom(room);
      broadcastRoom(room);
    }
  );

  socket.on('send_chat', (raw: unknown) => {
      const { code, text, playerId, authToken } = asRecord(raw);
      if (!allowRate(clientIp, 'send_chat', 10, 10_000)) return;
      const room = rooms[cleanStr(code, 12).toUpperCase()];
      if (!room) return;
      const slot = authenticatePlayerSlot(room, socket, playerId, authToken);
      const cleanText = cleanStr(text, 200);
      if (!slot || !cleanText) return;

      const now = new Date();
      const time = `${String(now.getHours()).padStart(2, '0')}:${String(
        now.getMinutes()
      ).padStart(2, '0')}`;

      room.chatMessages = [
        ...room.chatMessages,
        {
          id: `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
          sender: slot.name,
          senderRank: getReputationEffects(slot.state, slot.playerId).rank,
          text: cleanText,
          time,
        },
      ].slice(-50);

      persistRoom(room);
      broadcastRoom(room);
    }
  );

  socket.on('player_action', async (raw: unknown) => {
      try {
      const { code, type, payload, playerId, authToken, actionSeq } = asRecord(raw);
      if (!allowRate(clientIp, 'player_action', 45, 10_000)) return;
      if (typeof type !== 'string' || !type) return;
      const room = rooms[cleanStr(code, 12).toUpperCase()];
      if (!room) return;
      const slot = authenticatePlayerSlot(room, socket, playerId, authToken);
      if (!slot) {
        socket.emit('room_error', 'جلسة غير صالحة / Invalid session token');
        return;
      }
      // S3-04 Fix: Monotonic per-session actionSeq replay guard (drops replayed/stale packets cleanly)
      if (actionSeq !== undefined) {
        const seqNum = typeof actionSeq === 'number' && Number.isFinite(actionSeq) ? Math.floor(actionSeq) : -1;
        if (seqNum <= (slot.lastActionSeq ?? 0)) {
          return;
        }
        slot.lastActionSeq = seqNum;
      }

      const p = payload && typeof payload === 'object' ? payload : {};

      // S0.2 & S0.4: Lock actions while in mid-flight transit or serving synchronized custody days
      const isLockedInTransitOrCustody =
        Boolean(slot.inTransit) || (slot.inCustodyDaysLeft ?? 0) > 0;
      const isGovernanceAction =
        type === 'kick_player' ||
        type === 'toggle_room_lock' ||
        type === 'set_room_password' ||
        type === 'promote_admin' ||
        type === 'demote_admin' ||
        type === 'transfer_host';

      if (
        isLockedInTransitOrCustody &&
        !isGovernanceAction &&
        type !== 'surrender' &&
        type !== 'council_vote' &&
        type !== 'council_set_autovote' &&
        type !== 'force_tally_election' &&
        type !== 'sandbox_force_turn'
      ) {
        return;
      }

      // Clear queued travel if player modifies state after queueing (prevents stale travel Day Desync)
      if (
        slot.pendingTravel &&
        !isGovernanceAction &&
        type !== 'queue_travel' &&
        type !== 'toggle_ready' &&
        type !== 'council_set_autovote'
      ) {
        slot.pendingTravel = null;
        slot.ready = false;
      }

      switch (type) {
        case 'buy': {
          const qty = posInt(p.qty, 100_000);
          const id = cleanStr(p.id, 32);
          if (!qty || !id) break;
          const prevStock = slot.state.prices?.[id]?.stock ?? 0;
          slot.state = buyCommodity(slot.state, id, qty, slot.playerId);
          const consumedStock = Math.max(0, prevStock - (slot.state.prices?.[id]?.stock ?? 0));
          room.sharedSaturation = slot.state.saturation;
          room.sharedThirst = slot.state.thirst || room.sharedThirst;
          syncSharedEconomyToPlayers(room);
          syncCityMarketDeltaToOthers(room, slot.playerId, slot.state.cityId, id, consumedStock, 0);
          break;
        }
        case 'sell': {
          const qty = posInt(p.qty, 100_000);
          const id = cleanStr(p.id, 32);
          if (!qty || !id) break;
          const prevDemand = slot.state.prices?.[id]?.demand ?? 0;
          slot.state = sellCommodity(slot.state, id, qty, slot.playerId);
          const consumedDemand = Math.max(0, prevDemand - (slot.state.prices?.[id]?.demand ?? 0));
          room.sharedSaturation = slot.state.saturation;
          room.sharedThirst = slot.state.thirst || room.sharedThirst;
          room.sharedMarketControl = slot.state.marketControl;
          syncSharedEconomyToPlayers(room);
          syncCityMarketDeltaToOthers(room, slot.playerId, slot.state.cityId, id, 0, consumedDemand);
          break;
        }
        case 'dump_cargo': {
          const qty = posInt(p.qty, 100_000);
          const id = cleanStr(p.id, 32);
          if (!qty || !id) break;
          slot.state = dumpCargo(slot.state, id, qty, slot.playerId);
          break;
        }
        case 'heat_go_dark':
          slot.state = activateGoDark(slot.state, slot.playerId);
          break;
        case 'heat_break_cover':
          slot.state = breakCoverEarly(slot.state);
          break;
        case 'heat_burn_dossier':
          slot.state = burnFederalDossier(slot.state, slot.playerId);
          break;
        case 'heat_scapegoat':
          slot.state = executePreemptiveScapegoat(slot.state, slot.playerId);
          break;
        case 'law_buy_perk': {
          const perkId = cleanStr(p.perkId, 24);
          if (perkId === 'wiretap' || perkId === 'fixer' || perkId === 'iron_nerve') {
            slot.state = buyLawPerk(slot.state, perkId as LawPerkId);
          }
          break;
        }
        case 'law_gather_intel': {
          const agency = cleanStr(p.agency, 24);
          if (
            agency === 'local_pd' ||
            agency === 'customs_dea' ||
            agency === 'fbi' ||
            agency === 'interpol'
          ) {
            slot.state = gatherAgencyIntel(slot.state, agency as LawAgencyId);
          }
          break;
        }
        case 'law_blackmail': {
          const fileId = cleanStr(p.fileId, 64);
          const mode = cleanStr(p.mode, 24);
          if (fileId && (mode === 'expunge' || mode === 'compromise')) {
            slot.state = executeBlackmailOfficial(
              slot.state,
              fileId,
              mode as BlackmailMode,
              slot.playerId
            );
          }
          break;
        }
        case 'law_threat': {
          const agency = cleanStr(p.agency, 24);
          if (
            agency === 'local_pd' ||
            agency === 'customs_dea' ||
            agency === 'fbi' ||
            agency === 'interpol'
          ) {
            slot.state = executeDirectThreat(slot.state, agency as LawAgencyId, slot.playerId);
          }
          break;
        }
        case 'mafia_wash_rep': {
          const dir = cleanStr(p.direction, 24);
          if (dir === 'honor' || dir === 'revered' || dir === 'infamous') {
            slot.state = washUnderworldReputation(slot.state, dir);
            slot.rivalRelations = Object.fromEntries(
              slot.state.rivals.map((r) => [r.id, r.relation])
            );
          }
          break;
        }
        case 'mafia_family_gift': {
          const rivalId = cleanStr(p.rivalId, 32);
          if (rivalId) {
            slot.state = executeFamilyGift(slot.state, rivalId);
            slot.rivalRelations = Object.fromEntries(
              slot.state.rivals.map((r) => [r.id, r.relation])
            );
          }
          break;
        }
        case 'mafia_family_extort': {
          const rivalId = cleanStr(p.rivalId, 32);
          if (rivalId) {
            const prevCash = slot.state.dirtyCash;
            slot.state = executeFamilyExtort(slot.state, rivalId);
            if (slot.state.dirtyCash !== prevCash) {
              slot.rivalRelations = Object.fromEntries(
                slot.state.rivals.map((r) => [r.id, r.relation])
              );
              const prevRelById = new Map(room.rivals.map((r) => [r.id, r.relation]));
              room.rivals = slot.state.rivals.map((r) => ({
                ...r,
                relation: prevRelById.get(r.id) ?? r.relation,
                bribedForElection: false,
              }));
              syncRoomCouncilToPlayers(room);
            }
          }
          break;
        }
        case 'stash_open_upgrade':
          slot.state = openOrUpgradeStashHouse(slot.state, slot.playerId);
          break;
        case 'stash_downgrade_close':
          slot.state = downgradeOrCloseStashHouse(slot.state);
          break;
        case 'stash_hoard': {
          const qty = posInt(p.qty, 100_000);
          const id = cleanStr(p.id, 32);
          if (!qty || !id) break;
          const prevStock = slot.state.prices?.[id]?.stock ?? 0;
          slot.state = hoardMarketToStash(slot.state, id, qty, slot.playerId);
          const consumedStock = Math.max(0, prevStock - (slot.state.prices?.[id]?.stock ?? 0));
          room.sharedSaturation = slot.state.saturation;
          room.sharedThirst = slot.state.thirst || room.sharedThirst;
          syncSharedEconomyToPlayers(room);
          syncCityMarketDeltaToOthers(room, slot.playerId, slot.state.cityId, id, consumedStock, 0);
          break;
        }
        case 'stash_deposit': {
          const qty = posInt(p.qty, 100_000);
          const id = cleanStr(p.id, 32);
          if (!qty || !id) break;
          slot.state = depositCargoToStash(slot.state, id, qty);
          break;
        }
        case 'stash_withdraw': {
          const qty = posInt(p.qty, 100_000);
          const id = cleanStr(p.id, 32);
          if (!qty || !id) break;
          slot.state = withdrawStashToCargo(slot.state, id, qty);
          break;
        }
        case 'stash_toggle_drip': {
          const id = cleanStr(p.id, 32);
          if (!id) break;
          slot.state = toggleStashDrip(slot.state, id);
          break;
        }
        case 'stash_peak_dump': {
          const id = cleanStr(p.id, 32);
          if (!id) break;
          const prevStock = slot.state.prices?.[id]?.stock ?? 0;
          const prevDemand = slot.state.prices?.[id]?.demand ?? 0;
          slot.state = peakDumpStash(slot.state, id, slot.playerId);
          const consumedStock = Math.max(0, prevStock - (slot.state.prices?.[id]?.stock ?? 0));
          const consumedDemand = Math.max(0, prevDemand - (slot.state.prices?.[id]?.demand ?? 0));
          room.sharedSaturation = slot.state.saturation;
          room.sharedThirst = slot.state.thirst || room.sharedThirst;
          room.sharedMarketControl = slot.state.marketControl;
          syncSharedEconomyToPlayers(room);
          syncCityMarketDeltaToOthers(
            room,
            slot.playerId,
            slot.state.cityId,
            id,
            consumedStock,
            consumedDemand
          );
          break;
        }
        case 'cartel_set_policy':
          if (p.policy === 'undercut' || p.policy === 'balanced' || p.policy === 'squeeze') {
            slot.state = setCartelPolicy(slot.state, p.policy);
          }
          break;
        case 'city_cartel_policy': {
          const cid = cleanStr(p.cityId, 32);
          if (cid && (p.policy === 'undercut' || p.policy === 'balanced' || p.policy === 'squeeze')) {
            slot.state = setCityCartelPolicy(slot.state, cid, p.policy);
          }
          break;
        }
        case 'buy_precursors': {
          const drums = posInt(p.drums, 500);
          if (!drums) break;
          slot.state = buyPrecursors(slot.state, drums, slot.playerId);
          break;
        }
        case 'sell_precursors': {
          const drums = posInt(p.drums, 500);
          if (!drums) break;
          slot.state = sellPrecursors(slot.state, drums);
          break;
        }
        case 'bulk_refresh':
          slot.state = manualRefreshBulkTenders(slot.state);
          break;
        case 'bulk_execute': {
          const tenderId = cleanStr(p.tenderId, 80);
          if (!tenderId) break;
          slot.state = executeBulkTender(slot.state, tenderId, Boolean(p.useEscort), slot.playerId);
          room.sharedSaturation = slot.state.saturation;
          room.sharedMarketControl = slot.state.marketControl;
          syncSharedEconomyToPlayers(room);
          break;
        }
        case 'wholesale_post': {
          const qty = posInt(p.qty, 100_000);
          const id = cleanStr(p.id, 32);
          const tier = cleanStr(p.tier, 16);
          if (!qty || !id || !VALID_WHOLESALE_TIERS.has(tier)) break;
          slot.state.wholesaleListings = room.sharedWholesaleListings;
          slot.state = postWholesaleListing(
            slot.state,
            id,
            qty,
            tier as any,
            Boolean(p.fromStash),
            slot.playerId,
            slot.name,
            slot.name
          );
          room.sharedWholesaleListings = slot.state.wholesaleListings || [];
          syncSharedEconomyToPlayers(room);
          break;
        }
        case 'wholesale_buy': {
          const listingId = cleanStr(p.listingId, 64);
          if (!listingId) break;
          const listing = room.sharedWholesaleListings.find((l) => l.id === listingId);
          if (!listing || listing.sellerId === slot.playerId) break;
          const prevQty = listing.qty;
          const reqQty = p.qty !== undefined ? posInt(p.qty, 100_000) ?? undefined : undefined;
          slot.state.wholesaleListings = room.sharedWholesaleListings;
          slot.state = buyWholesaleListing(slot.state, listingId, reqQty, slot.playerId);
          room.sharedWholesaleListings = slot.state.wholesaleListings || [];
          room.sharedThirst = slot.state.thirst || room.sharedThirst;

          const updated = room.sharedWholesaleListings.find((l) => l.id === listingId);
          const boughtQty = prevQty - (updated ? updated.qty : 0);
          if (boughtQty > 0 && listing.isHuman && room.players[listing.sellerId]) {
            const sellerSlot = room.players[listing.sellerId];
            const sellerBrokerTax = getEffectiveBrokerTax(sellerSlot.state);
            const netUnit = Math.max(1, Math.round(listing.unitPrice * (1 - sellerBrokerTax)));
            const rev = boughtQty * netUnit;
            const p2pProfit = (netUnit - (listing.origAvgCost ?? listing.unitPrice)) * boughtQty;
            const item = COMMODITY_MAP[listing.commodityId];
            const p2pHeat = Math.min(
              4,
              Number((boughtQty * (item?.weight ?? 1) * 0.045 * (item?.heatFactor ?? 1)).toFixed(2))
            );
            const nextSellerHeat = Math.min(
              100,
              Math.round((sellerSlot.state.heat + p2pHeat) * 10) / 10
            );
            let nextSeller = recordLedger(
              appendLog(
                {
                  ...sellerSlot.state,
                  dirtyCash: sellerSlot.state.dirtyCash + rev,
                  heat: nextSellerHeat,
                },
                'success',
                `صفقة جملة P2P! اشترى ${slot.name} كمية ${boughtQty} ${
                  item?.nameAr || ''
                } من عرضك مقابل $${rev.toLocaleString()}!`,
                `P2P Wholesale Sale! ${slot.name} bought ${boughtQty}x ${
                  item?.nameEn || ''
                } from your lot for $${rev.toLocaleString()}!`
              ),
              {
                category: 'trade',
                kind: 'p2p_wholesale_sale',
                cityId: listing.cityId,
                itemId: listing.commodityId,
                qty: boughtQty,
                unitPrice: netUnit,
                cashDelta: rev,
                profit: p2pProfit,
                heatDelta: p2pHeat > 0 ? p2pHeat : undefined,
                titleAr: `بيع جملة P2P: ${boughtQty} ${item?.nameAr || ''}`,
                titleEn: `P2P Wholesale Sale: ${boughtQty}x ${item?.nameEn || ''}`,
                detailAr: `المشتري: ${slot.name} • +$${rev.toLocaleString()}`,
                detailEn: `Buyer: ${slot.name} • +$${rev.toLocaleString()}`,
                severity: 'positive',
              },
              { totalTradeRevenue: rev, totalRealizedProfit: p2pProfit }
            );
            if (p2pProfit > 0) {
              const rpGain = computeTradeProfitRp(p2pProfit, listing.purity);
              if (rpGain > 0) {
                nextSeller = awardReputation(
                  nextSeller,
                  rpGain,
                  `ربح صفقة جملة P2P (${item?.nameAr || ''})`,
                  `P2P wholesale profit (${item?.nameEn || ''})`,
                  { isTradeProfit: true, actorId: listing.sellerId }
                );
              }
            }
            sellerSlot.state = nextSeller;
          }
          syncSharedEconomyToPlayers(room);
          break;
        }
        case 'wholesale_cancel': {
          const listingId = cleanStr(p.listingId, 64);
          if (!listingId) break;
          slot.state.wholesaleListings = room.sharedWholesaleListings;
          slot.state = cancelWholesaleListing(slot.state, listingId, slot.playerId);
          room.sharedWholesaleListings = slot.state.wholesaleListings || [];
          syncSharedEconomyToPlayers(room);
          break;
        }
        case 'council_sabotage': {
          const rivalId = cleanStr(p.rivalId, 32);
          if (!rivalId) break;
          slot.state.wholesaleListings = room.sharedWholesaleListings;
          slot.state = sabotageRivalSupply(slot.state, rivalId, slot.playerId);
          slot.rivalRelations = Object.fromEntries(
            slot.state.rivals.map((r) => [r.id, r.relation])
          );
          const prevRelById = new Map(room.rivals.map((r) => [r.id, r.relation]));
          room.rivals = slot.state.rivals.map((r) => ({
            ...r,
            relation: prevRelById.get(r.id) ?? r.relation,
            bribedForElection: false,
          }));
          room.sharedThirst = slot.state.thirst || room.sharedThirst;
          room.sharedMarketControl = slot.state.marketControl;
          room.sharedWholesaleListings = slot.state.wholesaleListings || [];
          syncRoomCouncilToPlayers(room);
          break;
        }
        case 'council_set_autovote': {
          const mode: AutoVoteMode =
            p.mode === 'self' || p.mode === 'random' ? p.mode : 'manual';
          slot.autoVoteMode = mode;
          slot.state = {
            ...slot.state,
            council: { ...slot.state.council, autoVoteMode: mode },
          };
          if (
            room.council.electionPending &&
            !slot.state.gameOver &&
            !room.electionVotes[slot.playerId] &&
            mode !== 'manual'
          ) {
            const ids = (room.council.candidates || buildElectionCandidates(room)).map(
              (c) => c.id
            );
            room.electionVotes[slot.playerId] = pickAutoVoteTarget(
              ids,
              slot.playerId,
              mode,
              room.prngState ^ room.day
            );
            checkAndFinalizeSharedElection(room, false);
          }
          break;
        }
        case 'sandbox_action': {
          if (!canUseSandbox(room, slot) || !p.action || typeof p.action !== 'object') break;
          const act = p.action as SandboxAction;
          // S0.1 Security: Never allow snapshot injection, PRNG seed tampering, or difficulty hijacking on multiplayer server!
          if (act.kind === 'load_snapshot' || act.kind === 'set_prng_seed' || act.kind === 'set_difficulty') break;

          if (act.kind === 'fast_forward') {
            if (!allowRate(clientIp, 'sandbox_ff', 3, 60_000)) break;
            const steps = boundedInt(act.days, 1, 10) ?? 1;
            for (let s = 0; s < steps; s++) {
              if (room.council.electionPending) break;
              if (!tryAdvanceRoomTurn(room, true)) break;
            }
            break;
          }

          if (act.kind === 'jump_election_eve') {
            if (!allowRate(clientIp, 'sandbox_ff', 3, 60_000)) break;
            const rawSteps = room.council.nextElectionDay - room.day - 1;
            const steps = Math.max(0, Math.min(10, rawSteps));
            for (let s = 0; s < steps; s++) {
              if (room.council.electionPending) break;
              if (!tryAdvanceRoomTurn(room, true)) break;
            }
            break;
          }

          slot.state = applySandboxAction(slot.state, act);
          if (act.kind === 'become_godfather') {
            clearElectionTimer(room);
            room.council = {
              ...room.council,
              godfatherId: slot.playerId,
              godfatherNameAr: slot.name,
              godfatherNameEn: slot.name,
              decreeCooldownUntil: room.day,
              electionPending: false,
              electionDeadlineTs: null,
            };
            syncRoomCouncilToPlayers(room);
          } else if (act.kind === 'trigger_election_now') {
            room.council.nextElectionDay = room.day;
            startSharedElection(room);
            syncRoomCouncilToPlayers(room);
          } else if (act.kind === 'reset_decree_cooldown') {
            room.council.decreeCooldownUntil = room.day;
            syncRoomCouncilToPlayers(room);
          } else if (act.kind === 'set_market_item') {
            room.sharedSaturation = slot.state.saturation;
            room.sharedThirst = slot.state.thirst || room.sharedThirst;
            syncSharedEconomyToPlayers(room);
          } else if (act.kind === 'spawn_map_event' || act.kind === 'clear_map_events') {
            room.sharedMapEvents = slot.state.mapEvents || [];
            syncSharedEconomyToPlayers(room);
          }
          break;
        }
        case 'sandbox_force_turn': {
          if (!canUseSandbox(room, slot)) break;
          tryAdvanceRoomTurn(room, true);
          break;
        }
        case 'pay_debt': {
          const amt = posInt(p.amount);
          if (!amt) break;
          slot.state = payDebt(slot.state, amt, slot.playerId);
          break;
        }
        case 'surrender': {
          slot.state = surrenderGame(slot.state);
          slot.ready = false;
          slot.pendingTravel = null;
          slot.inTransit = null;
          slot.inCustodyDaysLeft = 0;
          purgePlayerListings(room, slot.playerId);
          clearGhostGodfather(room, slot.playerId);
          syncRoomCouncilToPlayers(room);
          delete room.electionVotes[slot.playerId];
          if (room.council.electionPending) {
            room.council.candidates = buildElectionCandidates(room);
            checkAndFinalizeSharedElection(room);
          }
          break;
        }
        case 'emergency_loan':
          slot.state = takeEmergencyLoan(slot.state);
          break;
        case 'street_hustle':
          slot.state = doStreetHustle(slot.state);
          break;
        case 'asset_build': {
          const typeId = cleanStr(p.typeId, 32);
          const cityId = cleanStr(p.cityId, 32);
          if (!ASSET_BLUEPRINT_MAP[typeId as keyof typeof ASSET_BLUEPRINT_MAP] || !CITY_MAP[cityId]) break;
          slot.state = buildAsset(slot.state, typeId as any, cityId, slot.playerId);
          break;
        }
        case 'asset_upgrade':
          slot.state = upgradeAsset(slot.state, cleanStr(p.assetId, 64), slot.playerId);
          break;
        case 'asset_switch_commodity':
          slot.state = switchAssetCommodity(
            slot.state,
            cleanStr(p.assetId, 64),
            cleanStr(p.commodityId, 32)
          );
          break;
        case 'asset_set_method': {
          const method = cleanStr(p.method, 32);
          if (!(method in PRODUCTION_METHODS)) break;
          slot.state = setAssetMethod(slot.state, cleanStr(p.assetId, 64), method as any);
          break;
        }
        case 'asset_set_contract': {
          const contract = cleanStr(p.contract, 32);
          if (!(contract in INPUT_CONTRACTS)) break;
          slot.state = setAssetContract(slot.state, cleanStr(p.assetId, 64), contract as any);
          break;
        }
        case 'asset_toggle_mothball':
          slot.state = toggleMothballAsset(slot.state, cleanStr(p.assetId, 64));
          break;
        case 'asset_assign_garrison': {
          const delta = boundedInt(p.delta, -50, 50);
          if (delta === null || delta === 0) break;
          slot.state = assignAssetGarrison(slot.state, cleanStr(p.assetId, 64), delta);
          break;
        }
        case 'asset_collect':
          slot.state = collectAssetOutput(slot.state, cleanStr(p.assetId, 64));
          break;
        case 'asset_liquidate':
          slot.state = liquidateAsset(slot.state, cleanStr(p.assetId, 64));
          break;
        case 'council_lobby': {
          const rivalId = cleanStr(p.rivalId, 32);
          if (!rivalId) break;
          const prevBribed = slot.bribedRivals.includes(rivalId);
          slot.state = lobbyRival(slot.state, rivalId, slot.playerId);
          const nowBribed = slot.state.rivals.find(
            (r) => r.id === rivalId
          )?.bribedForElection;
          if (!prevBribed && nowBribed) {
            slot.bribedRivals.push(rivalId);
            slot.rivalRelations = Object.fromEntries(
              slot.state.rivals.map((r) => [r.id, r.relation])
            );
            syncRoomCouncilToPlayers(room);
          }
          break;
        }
        case 'council_decree': {
          const decree = cleanStr(p.decree, 32);
          if (!VALID_DECREES.has(decree)) break;
          const prevCooldown = slot.state.council.decreeCooldownUntil;
          slot.state.wholesaleListings = room.sharedWholesaleListings;
          slot.state = issueGodfatherDecree(
            slot.state,
            decree as any,
            cleanStr(p.targetRivalId, 32) || undefined,
            slot.playerId
          );
          if (slot.state.council.decreeCooldownUntil !== prevCooldown) {
            const cdDays = Math.max(3, slot.state.council.decreeCooldownUntil - slot.state.day);
            room.council = {
              ...room.council,
              decreeCooldownUntil: room.day + cdDays,
              marketTaxActiveUntil:
                p.decree === 'market_tax'
                  ? room.day + 5
                  : room.council.marketTaxActiveUntil,
              nextElectionDay:
                p.decree === 'martial_law'
                  ? room.council.nextElectionDay + 5
                  : room.council.nextElectionDay,
              legitimacy: slot.state.council.legitimacy,
            };
            slot.rivalRelations = Object.fromEntries(
              slot.state.rivals.map((r) => [r.id, r.relation])
            );
            const prevRelById = new Map(room.rivals.map((r) => [r.id, r.relation]));
            room.rivals = slot.state.rivals.map((r) => ({
              ...r,
              relation: prevRelById.get(r.id) ?? r.relation,
              bribedForElection: false,
            }));
            room.sharedThirst = slot.state.thirst || room.sharedThirst;
            room.sharedWholesaleListings = slot.state.wholesaleListings || [];
            syncRoomCouncilToPlayers(room);
          }
          break;
        }
        case 'council_vote': {
          const candidateId = cleanStr(p.candidateId, 64);
          const validCandidates = room.council.candidates || buildElectionCandidates(room);
          if (
            candidateId &&
            validCandidates.some((c) => c.id === candidateId) &&
            room.council.electionPending &&
            !slot.state.gameOver &&
            !room.electionVotes[slot.playerId]
          ) {
            room.electionVotes[slot.playerId] = candidateId;
            checkAndFinalizeSharedElection(room, false);
          }
          break;
        }
        case 'force_tally_election': {
          const isManagerCaller = isRoomManager(getRoomGov(room), slot.playerId);
          const deadlinePassed =
            !room.council.electionDeadlineTs ||
            Date.now() >= room.council.electionDeadlineTs;
          if (
            room.council.electionPending &&
            !slot.state.gameOver &&
            (isManagerCaller || deadlinePassed)
          ) {
            if (deadlinePassed) {
              const ids = (room.council.candidates || buildElectionCandidates(room)).map((c) => c.id);
              for (const pl of Object.values(room.players)) {
                if (!pl.state.gameOver && !room.electionVotes[pl.playerId]) {
                  room.electionVotes[pl.playerId] = pickAutoVoteTarget(
                    ids,
                    pl.playerId,
                    pl.autoVoteMode === 'random' ? 'random' : 'self',
                    room.prngState ^ room.day
                  );
                }
              }
            }
            checkAndFinalizeSharedElection(room, true);
          }
          break;
        }
        case 'launder': {
          const amt = posInt(p.amount);
          if (!amt) break;
          slot.state = launderMoney(slot.state, amt);
          break;
        }
        case 'upgrade_front':
          slot.state = upgradeFront(slot.state);
          break;
        case 'downgrade_front':
          slot.state = downgradeFront(slot.state);
          break;
        case 'upgrade_cargo':
          slot.state = upgradeCargo(slot.state);
          break;
        case 'downgrade_cargo':
          slot.state = downgradeCargo(slot.state);
          break;
        case 'gang': {
          const act = cleanStr(p.action, 48);
          if (!act) break;
          slot.state = gangAction(slot.state, act as any, slot.playerId);
          break;
        }
        case 'bank_deposit': {
          const amt = posInt(p.amount);
          if (!amt) break;
          slot.state = depositChecking(slot.state, amt);
          break;
        }
        case 'bank_withdraw': {
          const amt = posInt(p.amount);
          if (!amt) break;
          slot.state = withdrawChecking(slot.state, amt);
          break;
        }
        case 'bank_open_cd': {
          const amt = posInt(p.amount);
          const term = boundedInt(p.termDays, 30, 365);
          if (!amt || !term) break;
          slot.state = openCD(slot.state, amt, term);
          break;
        }
        case 'bank_break_cd': {
          const id = cleanStr(p.id, 64);
          if (!id) break;
          slot.state = breakCD(slot.state, id);
          break;
        }
        case 'bank_buy_bond': {
          const amt = posInt(p.amount);
          if (!amt || (p.kind !== 'gov' && p.kind !== 'corp')) break;
          slot.state = buyBond(slot.state, p.kind, amt);
          break;
        }
        case 'bank_sell_bond': {
          const id = cleanStr(p.id, 64);
          if (!id) break;
          slot.state = sellBondEarly(slot.state, id);
          break;
        }
        case 'bank_unlock_offshore':
          slot.state = unlockOffshore(slot.state);
          break;
        case 'bank_deposit_offshore': {
          const amt = posInt(p.amount);
          if (!amt) break;
          slot.state = depositOffshore(slot.state, amt, slot.playerId);
          break;
        }
        case 'bank_withdraw_offshore': {
          const amt = posInt(p.amount);
          if (!amt) break;
          slot.state = withdrawOffshore(slot.state, amt);
          break;
        }
        case 'raid_choice': {
          if (
            p.choice !== 'escape' &&
            p.choice !== 'firefight' &&
            p.choice !== 'fallguy' &&
            p.choice !== 'bribe'
          ) {
            break;
          }
          const res = resolveRaidChoice(slot.state, p.choice, slot.playerId, true);
          slot.state =
            res.ar || res.en
              ? appendLog(res.nextState, res.logType, res.ar, res.en)
              : res.nextState;
          if ((res.deferredDays ?? 0) > 0) {
            slot.inCustodyDaysLeft = (slot.inCustodyDaysLeft ?? 0) + (res.deferredDays ?? 0);
            slot.ready = true;
          }
          break;
        }
        case 'trial_choice': {
          const validChoices = ['bail', 'acquittal', 'detention', 'defense', 'plea', 'flip'];
          if (!validChoices.includes(p.choice)) break;
          const res = resolveTrialChoice(
            slot.state,
            p.choice,
            cleanStr(p.targetRivalId, 32) || undefined,
            slot.playerId,
            true
          );
          slot.state =
            res.ar || res.en
              ? appendLog(res.nextState, res.logType, res.ar, res.en)
              : res.nextState;
          if ((res.deferredDays ?? 0) > 0) {
            slot.inCustodyDaysLeft = (slot.inCustodyDaysLeft ?? 0) + (res.deferredDays ?? 0);
            slot.ready = true;
          }
          if (p.choice === 'flip' && p.targetRivalId) {
            slot.rivalRelations = Object.fromEntries(
              slot.state.rivals.map((r) => [r.id, r.relation])
            );
            const prevRelById = new Map(room.rivals.map((r) => [r.id, r.relation]));
            room.rivals = slot.state.rivals.map((r) => ({
              ...r,
              relation: prevRelById.get(r.id) ?? r.relation,
              bribedForElection: false,
            }));
            room.sharedWholesaleListings = slot.state.wholesaleListings || [];
            syncRoomCouncilToPlayers(room);
          }
          break;
        }
        case 'queue_travel': {
          const cityId = cleanStr(p.cityId, 32);
          const targetCity = cityId ? CITY_MAP[cityId] : undefined;
          const nw = getNetWorth(slot.state, slot.playerId);
          const wantBribe = Boolean(p.withBribe);
          if (
            targetCity &&
            cityId !== slot.state.cityId &&
            (targetCity.unlockMinNetWorth <= 0 || nw >= targetCity.unlockMinNetWorth) &&
            !isLayingLow(slot.state) &&
            !slot.inTransit &&
            !room.council.electionPending &&
            !slot.state.activeRaid &&
            !slot.state.activeTrial &&
            !slot.state.gameOver
          ) {
            const crossBorder = isCrossBorderRoute(slot.state.cityId, cityId);
            const bribeApplies =
              wantBribe && doesCustomsBribeApply(slot.state, cityId);
            const heatFx = getHeatEffects(slot.state.heat);
            const blockedByNoFly =
              crossBorder &&
              (heatFx.internationalBlocked || isWantedNoFlyActive(slot.state)) &&
              !slot.state.gang.hasFakePassport &&
              !bribeApplies;
            const bribeCost = bribeApplies
              ? getCustomsBribeCost(slot.state, cityId)
              : 0;
            const totalTripCost = targetCity.travelCost + bribeCost;
            const availFunds =
              slot.state.dirtyCash +
              slot.state.cleanCash +
              slot.state.bank.checking;

            if (!blockedByNoFly && availFunds >= totalTripCost) {
              slot.pendingTravel = {
                cityId,
                withBribe: wantBribe,
              };
              slot.ready = true;
            }
          }
          break;
        }
        case 'toggle_ready':
          if (
            !room.council.electionPending &&
            !slot.state.activeRaid &&
            !slot.state.activeTrial &&
            !slot.state.gameOver
          ) {
            slot.ready = !slot.ready;
            if (!slot.ready) {
              slot.pendingTravel = null;
            }
          }
          break;
        case 'kick_player': {
          const targetId = cleanStr(p.targetPlayerId, 48);
          const targetSlot = targetId ? room.players[targetId] : undefined;
          if (!targetId || !targetSlot) break;
          const nextGov = applyKickPlayer(
            getRoomGov(room),
            slot.playerId,
            targetId,
            Object.keys(room.players)
          );
          if (!nextGov) {
            socket.emit('room_error', 'لا تملك صلاحية طرد هذا اللاعب / Not authorized to kick this player');
            break;
          }
          const kickedName = targetSlot.name;
          const kickedSocketId = targetSlot.socketId;
          const kickedIpHash = targetSlot.lastIpHash;
          delete room.players[targetId];
          delete room.electionVotes[targetId];
          purgePlayerListings(room, targetId);
          clearGhostGodfather(room, targetId);
          applyRoomGov(room, nextGov);
          if (kickedIpHash) {
            const nextIps = new Set(room.kickedIpHashes || []);
            nextIps.add(kickedIpHash);
            room.kickedIpHashes = Array.from(nextIps).slice(-100);
          }
          if (kickedSocketId) {
            io.to(kickedSocketId).emit(
              'room_kicked',
              `تم طردك من الغرفة بواسطة ${slot.name} / You were kicked from the room by ${slot.name}`
            );
            const targetSock = io.sockets.sockets.get(kickedSocketId);
            targetSock?.leave(room.code);
          }
          for (const pl of Object.values(room.players)) {
            pl.state = appendLog(
              pl.state,
              'warn',
              `تم طرد ${kickedName} من الغرفة بواسطة ${slot.name}.`,
              `${kickedName} was kicked from the room by ${slot.name}.`
            );
          }
          syncSharedEconomyToPlayers(room);
          if (room.council.electionPending) {
            room.council.candidates = buildElectionCandidates(room);
            checkAndFinalizeSharedElection(room);
          }
          break;
        }
        case 'toggle_room_lock': {
          const nextGov = applyToggleRoomLock(getRoomGov(room), slot.playerId);
          if (!nextGov) {
            socket.emit('room_error', 'هذه الصلاحية للهوست والـ Admins فقط / Host or Admin only');
            break;
          }
          applyRoomGov(room, nextGov);
          for (const pl of Object.values(room.players)) {
            pl.state = appendLog(
              pl.state,
              'info',
              nextGov.isLocked
                ? `تم قفل الغرفة بواسطة ${slot.name} (لا دخول للاعبين جدد).`
                : `تم فتح الغرفة بواسطة ${slot.name} لاستقبال لاعبين جدد.`,
              nextGov.isLocked
                ? `Room locked by ${slot.name} (no new players can join).`
                : `Room unlocked by ${slot.name} (open for new players).`
            );
          }
          break;
        }
        case 'set_room_password': {
          if (!allowRate(clientIp, 'set_room_password', 5, 60_000)) {
            socket.emit('room_error', 'محاولات كثيرة لتغيير كلمة السر / Too many password updates');
            break;
          }
          if (!canSetRoomPassword(getRoomGov(room), slot.playerId)) {
            socket.emit('room_error', 'هذه الصلاحية للهوست والـ Admins فقط / Host or Admin only');
            break;
          }
          const nextPass = cleanStr(p.password, 32);
          if (nextPass) {
            const salt = crypto.randomBytes(16).toString('hex');
            const computedHash = await hashRoomPasswordAsync(nextPass, salt);
            // S3-01 [P0] Re-verify room & manager role AFTER async scrypt so a kicked/demoted admin cannot mutate password!
            if (
              rooms[room.code] !== room ||
              !room.players[slot.playerId] ||
              !canSetRoomPassword(getRoomGov(room), slot.playerId)
            ) {
              break;
            }
            room.passwordSalt = salt;
            room.passwordHash = computedHash;
          } else {
            room.passwordSalt = null;
            room.passwordHash = null;
          }
          for (const pl of Object.values(room.players)) {
            pl.state = appendLog(
              pl.state,
              'info',
              nextPass
                ? `تم تعيين/تحديث كلمة سر الغرفة بواسطة ${slot.name}.`
                : `تمت إزالة كلمة سر الغرفة بواسطة ${slot.name}.`,
              nextPass
                ? `Room password was updated by ${slot.name}.`
                : `Room password was removed by ${slot.name}.`
            );
          }
          break;
        }
        case 'promote_admin': {
          const targetId = cleanStr(p.targetPlayerId, 48);
          const targetSlot = targetId ? room.players[targetId] : undefined;
          if (!targetId || !targetSlot) break;
          const nextGov = applyPromoteAdmin(
            getRoomGov(room),
            slot.playerId,
            targetId,
            Object.keys(room.players)
          );
          if (!nextGov) {
            socket.emit('room_error', 'ترقية الـ Admin حصرية لصاحب الغرفة فقط / Host only');
            break;
          }
          applyRoomGov(room, nextGov);
          for (const pl of Object.values(room.players)) {
            pl.state = appendLog(
              pl.state,
              'success',
              `تمت ترقية ${targetSlot.name} إلى Admin بكامل صلاحيات الإدارة!`,
              `${targetSlot.name} was promoted to Room Admin with full management privileges!`
            );
          }
          break;
        }
        case 'demote_admin': {
          const targetId = cleanStr(p.targetPlayerId, 48);
          const targetSlot = targetId ? room.players[targetId] : undefined;
          if (!targetId || !targetSlot) break;
          const nextGov = applyDemoteAdmin(
            getRoomGov(room),
            slot.playerId,
            targetId,
            Object.keys(room.players)
          );
          if (!nextGov) {
            socket.emit('room_error', 'تنزيل الـ Admin حصري لصاحب الغرفة فقط / Host only');
            break;
          }
          applyRoomGov(room, nextGov);
          for (const pl of Object.values(room.players)) {
            pl.state = appendLog(
              pl.state,
              'info',
              `تم سحب صلاحيات Admin من ${targetSlot.name}.`,
              `${targetSlot.name} was demoted from Room Admin.`
            );
          }
          break;
        }
        case 'transfer_host': {
          const targetId = cleanStr(p.targetPlayerId, 48);
          const targetSlot = targetId ? room.players[targetId] : undefined;
          if (!targetId || !targetSlot) break;
          const nextGov = applyTransferHost(
            getRoomGov(room),
            slot.playerId,
            targetId,
            Object.keys(room.players)
          );
          if (!nextGov) {
            socket.emit('room_error', 'نقل ملكية الغرفة حصري لصاحب الغرفة فقط / Host only');
            break;
          }
          applyRoomGov(room, nextGov);
          for (const pl of Object.values(room.players)) {
            pl.state = appendLog(
              pl.state,
              'success',
              `تم نقل قيادة الغرفة (Host) إلى ${targetSlot.name}!`,
              `Room Host ownership transferred to ${targetSlot.name}!`
            );
          }
          break;
        }
      }

      if (type !== 'sandbox_action') {
        const wasOver = slot.state.gameOver;
        slot.state = checkBankruptcy(slot.state, slot.playerId);
        if (!wasOver && slot.state.gameOver) {
          slot.ready = false;
          slot.pendingTravel = null;
          slot.inTransit = null;
          slot.inCustodyDaysLeft = 0;
          purgePlayerListings(room, slot.playerId);
          clearGhostGodfather(room, slot.playerId);
          syncRoomCouncilToPlayers(room);
          delete room.electionVotes[slot.playerId];
          if (room.council.electionPending) {
            room.council.candidates = buildElectionCandidates(room);
            checkAndFinalizeSharedElection(room);
          }
        }
      }

      tryAdvanceRoomTurn(room);
      persistRoom(room);
      broadcastRoom(room);
      } catch (err) {
        console.error('[Server] player_action error:', err);
        socket.emit('room_error', 'تعذّر تنفيذ الإجراء / Action failed');
      }
    }
  );

  socket.on('disconnect', () => {
    const curIpCount = activeSocketsByIp.get(clientIp) ?? 1;
    if (curIpCount <= 1) activeSocketsByIp.delete(clientIp);
    else activeSocketsByIp.set(clientIp, curIpCount - 1);
    for (const room of Object.values(rooms)) {
      const slot = Object.values(room.players).find((p) => p.socketId === socket.id);
      if (slot) {
        slot.connected = false;
        slot.disconnectedAt = Date.now();
        persistRoom(room);
        broadcastRoom(room);
      }
    }
  });
});

async function bootstrap() {
  await roomStore.init();
  const saved = await roomStore.loadAll<Omit<Room, 'electionTimer'>>();
  const now = Date.now();
  let restoredCount = 0;

  for (const [code, data] of Object.entries(saved)) {
    if (!data || !data.players || Object.keys(data.players).length === 0) continue;
    const restoredPlayers: Record<string, PlayerSlot> = {};
    for (const [pid, rawSlot] of Object.entries(data.players)) {
      const legacy = rawSlot as PlayerSlot & { authToken?: string };
      const { authToken: legacyPlain, ...cleanSlot } = legacy;
      const authTokenHash =
        cleanSlot.authTokenHash ||
        hashAuthToken(legacyPlain || generateAuthToken());
      restoredPlayers[pid] = {
        ...cleanSlot,
        authTokenHash,
        authTokenExpiresAt: cleanSlot.authTokenExpiresAt || now + AUTH_TOKEN_TTL_MS,
        connected: false,
        disconnectedAt: now,
      };
    }

    const restoredRoom: Room = {
      ...data,
      adminPlayerIds: normalizeAdminIds(
        data.hostPlayerId,
        data.adminPlayerIds,
        Object.keys(restoredPlayers)
      ),
      isLocked: Boolean(data.isLocked),
      passwordSalt: data.passwordSalt ?? null,
      passwordHash: data.passwordHash ?? null,
      kickedPlayerIds: normalizeKickedIds(data.kickedPlayerIds),
      ipBanSalt: data.ipBanSalt || crypto.randomBytes(12).toString('hex'),
      kickedIpHashes: Array.isArray(data.kickedIpHashes) ? data.kickedIpHashes.slice(-100) : [],
      sharedMapEvents: data.sharedMapEvents || [],
      players: restoredPlayers,
      electionTimer: null,
    };
    rooms[code] = restoredRoom;
    restoredCount += 1;

    if (restoredRoom.council?.electionPending) {
      const deadline = restoredRoom.council.electionDeadlineTs ?? now;
      armElectionDeadlineTimer(restoredRoom, Math.max(1500, deadline - now));
    }
  }

  if (restoredCount > 0) {
    console.log(`[Store] Restored ${restoredCount} active room(s) from persistence.`);
  }

  const PORT = process.env.PORT || 3001;
  server.listen(PORT, () => {
    console.log(`Black Ledger Multiplayer Server running on http://localhost:${PORT}`);
    if (ALLOWED_ORIGINS.length === 0) {
      console.warn(
        process.env.NODE_ENV === 'production'
          ? '[Security] ALLOWED_ORIGINS env var is NOT set in production — all cross-origin browser requests will be blocked!'
          : '[Security] ALLOWED_ORIGINS env var not set; allowing localhost dev origins only.'
      );
    }
  });
}

const handleShutdown = async () => {
  await roomStore.flushAll();
  process.exit(0);
};
process.on('SIGINT', handleShutdown);
process.on('SIGTERM', handleShutdown);

bootstrap().catch((err) => {
  console.error('[Fatal] Failed to bootstrap server:', err);
  process.exit(1);
});
