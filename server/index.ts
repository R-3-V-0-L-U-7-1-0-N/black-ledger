import cors from 'cors';
import crypto from 'crypto';
import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import { createInitialCouncil } from '../src/engine/council';
import { generateCityPrices } from '../src/engine/market';
import { getReputationEffects } from '../src/engine/reputation';
import {
  normalizeAdminIds,
  normalizeKickedIds,
  pickSuccessorHost,
} from '../src/engine/roomGovernance';
import { createInitialState } from '../src/engine/turnProcessor';
import { dispatchPlayerAction } from './actionHandlers';
import { createLogger } from './logger';
import {
  ROOM_SYNC_CONSTANTS,
  buildElectionCandidates,
  clearElectionTimer,
  clearGhostGodfather,
  createRoomSyncController,
  generateFallbackPlayerId,
  generateRoomCode,
  getRoomGov,
  purgePlayerListings,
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
  parseCreateRoomPayload,
  parseJoinRoomPayload,
  parseLeaveRoomPayload,
  parsePlayerActionEnvelope,
  parseRejoinRoomPayload,
  parseSendChatPayload,
} from './validation';

const logger = createLogger('server');
const ALLOWED_ORIGINS = parseAllowedOrigins();
const corsOptions = createCorsOptions(ALLOWED_ORIGINS);
const { trustProxy, hops: trustProxyHops } = getTrustProxyConfig();
const rateLimiter = createRateLimiter();
const activeSocketsByIp = new Map<string, number>();

const roomStore = createRoomStore();
const rooms: Record<string, Room> = {};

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

// BUG-013 Fix: 5-second health check cache avoids redundant Neon DB round-trips on rapid /ready probes
let cachedReadyHealth: { ts: number; health: Awaited<ReturnType<typeof roomStore.healthCheck>> } | null = null;
const readyHandler = async (_req: express.Request, res: express.Response) => {
  const now = Date.now();
  const health =
    cachedReadyHealth && now - cachedReadyHealth.ts < 5_000
      ? cachedReadyHealth.health
      : await roomStore.healthCheck();
  if (!cachedReadyHealth || now - cachedReadyHealth.ts >= 5_000) {
    cachedReadyHealth = { ts: now, health };
  }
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
      const initial = createInitialState(input.durationMode, seed, input.difficulty, input.gameMode, input.victoryGoal);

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
        gameMode: input.gameMode,
        victoryGoal: input.victoryGoal,
        sandbox: input.sandbox,
        sandboxPolicy: input.sandboxPolicy,
        seed,
        prngState: initial.prngState,
        day: 1,
        sharedSaturation: initial.saturation,
        sharedThirst: initial.thirst || {},
        sharedMarketControl: initial.marketControl,
        sharedWholesaleListings: initial.wholesaleListings || [],
        sharedGlobalBulkListings: [],
        sharedMapEvents: initial.mapEvents || [],
        rivals: initial.rivals,
        syndicateWorld: initial.syndicateWorld,
        warfare: initial.warfare,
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
        socket.emit(
          'room_error',
          'هذا الاسم مستخدم بالفعل في الغرفة / Nickname is already taken in this room'
        );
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
        socket.emit(
          'room_error',
          'هذا الاسم مستخدم بالفعل في الغرفة / Nickname is already taken in this room'
        );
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
        room.difficulty,
        room.gameMode || 'tycoon',
        room.victoryGoal || 'open'
      );
      initial.day = room.day;
      initial.saturation = room.sharedSaturation;
      initial.thirst = room.sharedThirst;
      if (room.sharedMarketControl) {
        initial.marketControl = room.sharedMarketControl;
      }
      initial.wholesaleListings = room.sharedWholesaleListings;
      if (room.sharedGlobalBulkListings && initial.bulkMarket) {
        initial.bulkMarket = { ...initial.bulkMarket, globalListings: room.sharedGlobalBulkListings };
      }
      if (room.syndicateWorld) {
        initial.syndicateWorld = room.syndicateWorld;
      }
      if (room.warfare) {
        initial.warfare = room.warfare;
      }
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
    if (!rateLimiter.allow(clientIp, 'send_chat', 10, 10_000)) {
      socket.emit('room_error', 'رسائل كثيرة جدًا، تمهّل لحظة / Chat rate limit exceeded');
      return;
    }
    const parsed = parseSendChatPayload(raw);
    if (!parsed.ok) {
      socket.emit('room_error', 'بيانات المحادثة غير صالحة / Invalid chat payload');
      return;
    }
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
      if (!rateLimiter.allow(clientIp, 'player_action', 45, 10_000)) {
        socket.emit('room_error', 'طلبات كثيرة جدًا، تمهّل لحظة / Action rate limit exceeded');
        return;
      }
      const parsed = parsePlayerActionEnvelope(raw);
      if (!parsed.ok) {
        socket.emit('room_error', 'حزمة إجراء غير صالحة / Invalid action envelope');
        return;
      }
      const { roomCode, playerId, authToken, type, payload, hasActionSeq, actionSeq } = parsed.data;

      const room = rooms[roomCode];
      if (!room) return;
      const slot = authenticatePlayerSlot(room, socket, playerId, authToken);
      if (!slot) {
        socket.emit('room_error', 'جلسة غير صالحة / Invalid session token');
        return;
      }

      await dispatchPlayerAction(
        {
          room,
          rooms,
          slot,
          clientIp,
          rateLimiter,
          sync,
          emitError: (msg) => socket.emit('room_error', msg),
          notifyKickedSocket: (kickedSocketId, code, msg) => {
            io.to(kickedSocketId).emit('room_kicked', msg);
            io.sockets.sockets.get(kickedSocketId)?.leave(code);
          },
        },
        { type, payload, hasActionSeq, actionSeq }
      );
    } catch (err) {
      logger.error('player_action error', { err });
      socket.emit('room_error', 'تعذّر تنفيذ الإجراء / Action failed');
    }
  });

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
      gameMode: data.gameMode || 'tycoon',
      victoryGoal: data.victoryGoal || 'open',
      sharedGlobalBulkListings: data.sharedGlobalBulkListings || [],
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
