import cors from 'cors';
import crypto from 'crypto';
import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import { ASSET_BLUEPRINT_MAP, INPUT_CONTRACTS, PRODUCTION_METHODS } from '../src/data/assets';
import { CITY_MAP } from '../src/data/cities';
import { COMMODITY_MAP } from '../src/data/commodities';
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
import { executeBulkTender, manualRefreshBulkTenders } from '../src/engine/bulkMarket';
import { resolveRaidChoice, resolveTrialChoice } from '../src/engine/combat';
import {
  createInitialCouncil,
  issueGodfatherDecree,
  lobbyRival,
  pickAutoVoteTarget,
} from '../src/engine/council';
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
  activateGoDark,
  breakCoverEarly,
  burnFederalDossier,
  executePreemptiveScapegoat,
  isLayingLow,
} from '../src/engine/heatOps';
import { recordLedger } from '../src/engine/ledger';
import {
  doesCustomsBribeApply,
  generateCityPrices,
  getCustomsBribeCost,
  getEffectiveBrokerTax,
  getHeatEffects,
  getNetWorth,
  isCrossBorderRoute,
} from '../src/engine/market';
import { setCityCartelPolicy } from '../src/engine/monopoly';
import {
  awardReputation,
  computeTradeProfitRp,
  getReputationEffects,
} from '../src/engine/reputation';
import {
  applyDemoteAdmin,
  applyKickPlayer,
  applyPromoteAdmin,
  applyToggleRoomLock,
  applyTransferHost,
  canSetRoomPassword,
  isRoomManager,
  normalizeAdminIds,
  normalizeKickedIds,
  pickSuccessorHost,
} from '../src/engine/roomGovernance';
import { SandboxAction, applySandboxAction } from '../src/engine/sandbox';
import {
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
  surrenderGame,
  takeEmergencyLoan,
  upgradeCargo,
  upgradeFront,
} from '../src/engine/turnProcessor';
import type { AutoVoteMode, BlackmailMode, LawAgencyId, LawPerkId } from '../src/engine/types';
import {
  executeFamilyExtort,
  executeFamilyGift,
  washUnderworldReputation,
} from '../src/engine/underworld';
import {
  buyLawPerk,
  executeBlackmailOfficial,
  executeDirectThreat,
  gatherAgencyIntel,
  isWantedNoFlyActive,
} from '../src/engine/wanted';
import { createLogger } from './logger';
import {
  ROOM_SYNC_CONSTANTS,
  applyRoomGov,
  buildElectionCandidates,
  canUseSandbox,
  clearElectionTimer,
  clearGhostGodfather,
  createRoomSyncController,
  generateFallbackPlayerId,
  generateRoomCode,
  getRoomGov,
  purgePlayerListings,
  syncCityMarketDeltaToOthers,
  syncRoomCouncilToPlayers,
  syncSharedEconomyToPlayers,
} from './roomSync';
import {
  SECURITY_CONSTANTS,
  authenticatePlayerSlot,
  createCorsOptions,
  createRateLimiter,
  generateAuthToken,
  getClientIp,
  getTrustProxyConfig,
  hashAuthToken,
  hashClientIp,
  hashRoomPasswordAsync,
  parseAllowedOrigins,
  securityHeadersMiddleware,
  verifyRoomPasswordAsync,
  verifySlotToken,
} from './security';
import { createRoomStore } from './store';
import { PlayerSlot, ReadinessResponse, Room, SerializedRoom, ServerStatusResponse } from './types';
import {
  boundedInt,
  cleanStr,
  parseCreateRoomPayload,
  parseJoinRoomPayload,
  parseLeaveRoomPayload,
  parseRejoinRoomPayload,
  parseSendChatPayload,
  posInt,
} from './validation';

const logger = createLogger('server');
const ALLOWED_ORIGINS = parseAllowedOrigins();
const corsOptions = createCorsOptions(ALLOWED_ORIGINS);
const { trustProxy, hops: trustProxyHops } = getTrustProxyConfig();
const rateLimiter = createRateLimiter();
const activeSocketsByIp = new Map<string, number>();

const roomStore = createRoomStore();
const rooms: Record<string, Room> = {};

const VALID_WHOLESALE_TIERS = new Set(['undercut', 'market', 'premium']);
const VALID_DECREES = new Set(['market_tax', 'bribe_precinct', 'martial_law', 'fbi_tipoff']);

// Temporary helper used only inside player_action (will be eliminated in Phase 2C actionHandlers.ts)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function asRecord(val: unknown): Record<string, any> {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : {};
}

const app = express();
app.disable('x-powered-by');
app.use(securityHeadersMiddleware);

const statusHandler = (_req: express.Request, res: express.Response) => {
  const payload: ServerStatusResponse = {
    ok: true,
    version: '2.0.0',
    sandboxSupported: true,
    persistence: roomStore.mode,
    corsLocked: ALLOWED_ORIGINS.length > 0,
    activeRooms: Object.keys(rooms).length,
  };
  res.json(payload);
};

const readyHandler = async (_req: express.Request, res: express.Response) => {
  const health = await roomStore.healthCheck();
  const payload: ReadinessResponse = {
    ok: health.ok,
    version: '2.0.0',
    persistence: health.mode,
    storeLatencyMs: health.latencyMs,
    activeRooms: Object.keys(rooms).length,
    ...(health.error ? { error: health.error } : {}),
  };
  res.status(health.ok ? 200 : 503).json(payload);
};

app.get('/health', cors(), statusHandler);
app.get('/api/status', cors(), statusHandler);
app.get('/ready', cors(), readyHandler);
app.use(cors(corsOptions));

const server = http.createServer(app);
const io = new Server(server, {
  cors: corsOptions,
  maxHttpBufferSize: 1e6,
});

const sync = createRoomSyncController({ io, rooms, roomStore, logger });
const {
  persistRoom,
  removeRoom,
  broadcastRoom,
  armElectionDeadlineTimer,
  startSharedElection,
  checkAndFinalizeSharedElection,
  tryAdvanceRoomTurn,
} = sync;

const sweepInterval = setInterval(() => {
  rateLimiter.pruneStale();
  sync.sweepDisconnectedPlayers();
}, ROOM_SYNC_CONSTANTS.sweepIntervalMs);
sweepInterval.unref();

io.on('connection', (socket) => {
  const clientIp = getClientIp(socket, trustProxy, trustProxyHops);
  if (!rateLimiter.allow(clientIp, 'connect', 45, 60_000)) {
    socket.emit('room_error', 'محاولات اتصال كثيرة جدًا / Too many connection attempts');
    socket.disconnect(true);
    return;
  }
  const ipCount = (activeSocketsByIp.get(clientIp) ?? 0) + 1;
  if (ipCount > SECURITY_CONSTANTS.maxSocketsPerIp) {
    socket.emit('room_error', 'اتصالات كثيرة جدًا من نفس العنوان / Too many concurrent connections');
    socket.disconnect(true);
    return;
  }
  activeSocketsByIp.set(clientIp, ipCount);
  logger.debug('Socket connected', { socketId: socket.id });

  socket.on('create_room', async (raw: unknown) => {
    try {
      if (!rateLimiter.allow(clientIp, 'create_room', 5, 60_000)) {
        socket.emit('room_error', 'طلبات كثيرة جدًا، حاول بعد لحظة / Too many requests');
        return;
      }
      if (Object.keys(rooms).length >= ROOM_SYNC_CONSTANTS.maxRooms) {
        socket.emit('room_error', 'السيرفر ممتلئ حاليًا / Server room limit reached');
        return;
      }

      const parsed = parseCreateRoomPayload(raw);
      if (!parsed.ok) {
        socket.emit('room_error', 'بيانات غير صالحة / Invalid payload');
        return;
      }
      const input = parsed.data;
      if (!input.playerName) {
        socket.emit('room_error', 'يجب إدخال اسم مستعار / Nickname is required');
        return;
      }

      const pid = input.playerId || generateFallbackPlayerId();
      const authToken = generateAuthToken();
      const seed = crypto.randomInt(1, 2_147_483_647);
      const initial = createInitialState(input.durationMode, seed, input.difficulty);

      const passwordSalt = input.password ? crypto.randomBytes(16).toString('hex') : null;
      const passwordHash =
        input.password && passwordSalt
          ? await hashRoomPasswordAsync(input.password, passwordSalt)
          : null;

      // S3-01 TOCTOU re-check after async scrypt
      if (!socket.connected) return;
      if (Object.keys(rooms).length >= ROOM_SYNC_CONSTANTS.maxRooms) {
        socket.emit('room_error', 'السيرفر ممتلئ حاليًا / Server room limit reached');
        return;
      }

      const code = generateRoomCode(rooms);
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
        durationMode: input.durationMode,
        difficulty: input.difficulty,
        sandbox: input.sandbox,
        sandboxPolicy: input.sandboxPolicy,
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
            authTokenExpiresAt: Date.now() + SECURITY_CONSTANTS.authTokenTtlMs,
            lastActionSeq: 0,
            lastIpHash: hashClientIp(clientIp, ipBanSalt),
            socketId: socket.id,
            connected: true,
            disconnectedAt: null,
            name: input.playerName,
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
      logger.error('create_room error', { err });
      socket.emit('room_error', 'تعذّر إنشاء الغرفة / Failed to create room');
    }
  });

  socket.on('join_room', async (raw: unknown) => {
    try {
      if (!rateLimiter.allow(clientIp, 'join_room', 20, 60_000)) {
        socket.emit('room_error', 'طلبات كثيرة جدًا / Too many join attempts');
        return;
      }

      const parsed = parseJoinRoomPayload(raw);
      if (!parsed.ok) {
        socket.emit('room_error', 'الغرفة غير موجودة / Room not found');
        return;
      }
      const input = parsed.data;
      if (!input.playerName) {
        socket.emit('room_error', 'يجب إدخال اسم مستعار / Nickname is required');
        return;
      }

      const cleanCode = input.roomCode;
      const room = rooms[cleanCode];
      if (!room) {
        socket.emit('room_error', 'الغرفة غير موجودة / Room not found');
        return;
      }

      let pid = input.playerId || generateFallbackPlayerId();

      if (room.players[pid]) {
        const existing = room.players[pid];
        if (verifySlotToken(existing, input.authToken || undefined)) {
          const nameTakenByOther = Object.values(room.players).some(
            (pl) => pl.playerId !== pid && pl.name.toLowerCase() === input.playerName.toLowerCase()
          );
          const rotatedToken = generateAuthToken();
          existing.prevAuthTokenHash = existing.authTokenHash;
          existing.prevAuthTokenGraceUntil = Date.now() + SECURITY_CONSTANTS.tokenRotationGraceMs;
          existing.authTokenHash = hashAuthToken(rotatedToken);
          existing.authTokenExpiresAt = Date.now() + SECURITY_CONSTANTS.authTokenTtlMs;
          if (existing.socketId && existing.socketId !== socket.id) {
            io.sockets.sockets.get(existing.socketId)?.leave(cleanCode);
          }
          existing.socketId = socket.id;
          existing.connected = true;
          existing.disconnectedAt = null;
          if (!nameTakenByOther) existing.name = input.playerName;
          socket.join(cleanCode);
          socket.emit('session_auth', { code: cleanCode, playerId: pid, authToken: rotatedToken });
          syncRoomCouncilToPlayers(room);
          persistRoom(room);
          broadcastRoom(room);
          return;
        }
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
          (pl) => pl.name.toLowerCase() === input.playerName.toLowerCase()
        )
      ) {
        socket.emit('room_error', 'هذا الاسم مستخدم بالفعل في الغرفة / Nickname is already taken in this room');
        return;
      }
      if (!(await verifyRoomPasswordAsync(room, input.password || undefined))) {
        socket.emit('room_error', 'كلمة سر الغرفة غير صحيحة / Incorrect room password');
        return;
      }

      // S3-01 Re-verify all invariants AFTER async scrypt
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
          (pl) => pl.name.toLowerCase() === input.playerName.toLowerCase()
        )
      ) {
        socket.emit('room_error', 'هذا الاسم مستخدم بالفعل في الغرفة / Nickname is already taken in this room');
        return;
      }
      if (room.players[pid]) {
        pid = generateFallbackPlayerId();
      }
      if (Object.keys(room.players).length >= ROOM_SYNC_CONSTANTS.maxPlayersPerRoom) {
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
        authTokenExpiresAt: Date.now() + SECURITY_CONSTANTS.authTokenTtlMs,
        lastActionSeq: 0,
        lastIpHash: joinerIpHash,
        socketId: socket.id,
        connected: true,
        disconnectedAt: null,
        name: input.playerName,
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
      logger.error('join_room error', { err });
      socket.emit('room_error', 'تعذّر الانضمام للغرفة / Failed to join room');
    }
  });

  socket.on('rejoin_room', (raw: unknown) => {
    if (!rateLimiter.allow(clientIp, 'rejoin_room', 12, 60_000)) return;
    const parsed = parseRejoinRoomPayload(raw);
    if (!parsed.ok) {
      socket.emit('room_error', 'انتهت صلاحية الجلسة أو الغرفة / Session or room expired');
      return;
    }
    const { roomCode: cleanCode, playerId, authToken } = parsed.data;
    const room = rooms[cleanCode];
    const slot = room?.players[playerId];
    if (!room || !slot || !verifySlotToken(slot, authToken)) {
      socket.emit('room_error', 'انتهت صلاحية الجلسة أو الغرفة / Session or room expired');
      return;
    }

    const rotatedToken = generateAuthToken();
    slot.prevAuthTokenHash = slot.authTokenHash;
    slot.prevAuthTokenGraceUntil = Date.now() + SECURITY_CONSTANTS.tokenRotationGraceMs;
    slot.authTokenHash = hashAuthToken(rotatedToken);
    slot.authTokenExpiresAt = Date.now() + SECURITY_CONSTANTS.authTokenTtlMs;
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
  });

  socket.on('leave_room', (raw: unknown) => {
    if (!rateLimiter.allow(clientIp, 'leave_room', 10, 60_000)) return;
    const parsed = parseLeaveRoomPayload(raw);
    if (!parsed.ok) return;
    const { roomCode: cleanCode, playerId, authToken } = parsed.data;
    const room = rooms[cleanCode];
    if (!room) return;

    const slot = authenticatePlayerSlot(room, socket, playerId, authToken);
    if (!slot) return;

    delete room.players[slot.playerId];
    delete room.electionVotes[slot.playerId];
    clearGhostGodfather(room, slot.playerId);
    purgePlayerListings(room, slot.playerId);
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
  });

  socket.on('send_chat', (raw: unknown) => {
    if (!rateLimiter.allow(clientIp, 'send_chat', 10, 10_000)) return;
    const parsed = parseSendChatPayload(raw);
    if (!parsed.ok) return;
    const { roomCode, playerId, authToken, text } = parsed.data;
    const room = rooms[roomCode];
    if (!room) return;
    const slot = authenticatePlayerSlot(room, socket, playerId, authToken);
    if (!slot) return;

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
        text,
        time,
      },
    ].slice(-ROOM_SYNC_CONSTANTS.maxChatMessages);

    persistRoom(room);
    broadcastRoom(room);
  });

  socket.on('player_action', async (raw: unknown) => {
      try {
      const { code, type, payload, playerId, authToken, actionSeq } = asRecord(raw);
      if (!rateLimiter.allow(clientIp, 'player_action', 45, 10_000)) return;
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
            if (!rateLimiter.allow(clientIp, 'sandbox_ff', 3, 60_000)) break;
            const steps = boundedInt(act.days, 1, 10) ?? 1;
            for (let s = 0; s < steps; s++) {
              if (room.council.electionPending) break;
              if (!tryAdvanceRoomTurn(room, true)) break;
            }
            break;
          }

          if (act.kind === 'jump_election_eve') {
            if (!rateLimiter.allow(clientIp, 'sandbox_ff', 3, 60_000)) break;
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
          if (!rateLimiter.allow(clientIp, 'set_room_password', 5, 60_000)) {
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
        logger.error('player_action error', { err });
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
  const saved = await roomStore.loadAll<SerializedRoom>();
  const now = Date.now();
  let restoredCount = 0;

  for (const [code, data] of Object.entries(saved)) {
    if (!data || !data.players || Object.keys(data.players).length === 0) continue;
    const restoredPlayers: Record<string, PlayerSlot> = {};
    for (const [pid, rawSlot] of Object.entries(data.players)) {
      const legacy = rawSlot as PlayerSlot & { authToken?: string };
      const { authToken: legacyPlain, ...cleanSlot } = legacy;
      const authTokenHash =
        cleanSlot.authTokenHash || hashAuthToken(legacyPlain || generateAuthToken());
      restoredPlayers[pid] = {
        ...cleanSlot,
        authTokenHash,
        authTokenExpiresAt: cleanSlot.authTokenExpiresAt || now + SECURITY_CONSTANTS.authTokenTtlMs,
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
      kickedIpHashes: Array.isArray(data.kickedIpHashes)
        ? data.kickedIpHashes.slice(-ROOM_SYNC_CONSTANTS.maxKickedIpHashes)
        : [],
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
    logger.info('Restored active rooms from persistence', { restoredCount });
  }

  const PORT = process.env.PORT || 3001;
  server.listen(PORT, () => {
    logger.info('Black Ledger Multiplayer Server listening', {
      port: PORT,
      persistence: roomStore.mode,
      corsLocked: ALLOWED_ORIGINS.length > 0,
    });
    if (ALLOWED_ORIGINS.length === 0) {
      logger.warn(
        process.env.NODE_ENV === 'production'
          ? 'ALLOWED_ORIGINS env var is NOT set in production — all cross-origin browser requests will be blocked!'
          : 'ALLOWED_ORIGINS env var not set; allowing localhost dev origins only.'
      );
    }
  });
}

let isShuttingDown = false;
const handleShutdown = async (signal: string) => {
  if (isShuttingDown) return;
  isShuttingDown = true;
  logger.info('Graceful shutdown initiated', { signal });
  clearInterval(sweepInterval);
  for (const room of Object.values(rooms)) {
    clearElectionTimer(room);
  }
  await new Promise<void>((resolve) => {
    io.close(() => {
      server.close(() => resolve());
    });
  });
  await roomStore.flushAll();
  process.exit(0);
};
process.on('SIGINT', () => void handleShutdown('SIGINT'));
process.on('SIGTERM', () => void handleShutdown('SIGTERM'));

bootstrap().catch((err) => {
  logger.error('Fatal error bootstrapping server', { err });
  process.exit(1);
});
