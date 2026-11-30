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
  WholesaleListing,
} from '../src/engine/types';
import {
  advanceDays,
  appendLog,
  buyCommodity,
  createInitialState,
  doStreetHustle,
  gangAction,
  launderMoney,
  payDebt,
  sellCommodity,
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
  hoardMarketToStash,
  openOrUpgradeStashHouse,
  peakDumpStash,
  postWholesaleListing,
  sabotageRivalSupply,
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
import { getNetWorth } from '../src/engine/market';
import { CITY_MAP } from '../src/data/cities';
import { COMMODITY_MAP } from '../src/data/commodities';

const app = express();
app.use(cors());

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] },
});

interface ChatMessage {
  id: string;
  sender: string;
  text: string;
  time: string;
}

interface PlayerSlot {
  playerId: string;
  socketId: string;
  connected: boolean;
  disconnectedAt: number | null;
  name: string;
  ready: boolean;
  autoVoteMode: AutoVoteMode;
  pendingTravel: { cityId: string; withBribe: boolean } | null;
  bribedRivals: string[];
  state: GameState;
}

interface Room {
  code: string;
  hostPlayerId: string;
  durationMode: DurationMode;
  difficulty: DifficultyLevel;
  sandbox: boolean;
  sandboxPolicy: SandboxPolicy;
  seed: number;
  prngState: number;
  day: number;
  sharedSaturation: GameState['saturation'];
  sharedThirst: Record<string, Record<string, number>>;
  sharedWholesaleListings: WholesaleListing[];
  rivals: CouncilRival[];
  council: CouncilState;
  electionVotes: Record<string, string>;
  electionTimer: ReturnType<typeof setTimeout> | null;
  chatMessages: ChatMessage[];
  players: Record<string, PlayerSlot>;
}

const rooms: Record<string, Room> = {};
const DISCONNECT_GRACE_MS = 3 * 60 * 1000;
const VALID_DIFFICULTIES: DifficultyLevel[] = [
  'easy',
  'medium',
  'hard',
  'legendary',
];

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    version: 'war-economy-v2',
    sandboxSupported: true,
    activeRooms: Object.keys(rooms).length,
  });
});

function sanitizeDifficulty(val?: DifficultyLevel): DifficultyLevel {
  return val && VALID_DIFFICULTIES.includes(val) ? val : 'medium';
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'BL-';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function generateFallbackPlayerId(socketId: string): string {
  return `p-${socketId}-${Math.random().toString(36).slice(2, 6)}`;
}

function findPlayerSlot(
  room: Room,
  socketId: string,
  playerId?: string
): PlayerSlot | null {
  if (playerId && room.players[playerId]) {
    const slot = room.players[playerId];
    if (slot.socketId !== socketId || !slot.connected) {
      slot.socketId = socketId;
      slot.connected = true;
      slot.disconnectedAt = null;
    }
    return slot;
  }
  return Object.values(room.players).find((p) => p.socketId === socketId) || null;
}

function canUseSandbox(room: Room, slot: PlayerSlot): boolean {
  if (!room.sandbox) return false;
  if (room.sandboxPolicy === 'open') return true;
  return room.hostPlayerId === slot.playerId;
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
      netWorth: getNetWorth(p.state),
      influence: 15 + p.state.frontLevel * 10,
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
    // Pre-apply votes for players who enabled Auto: Self or Auto: Random
    if (p.autoVoteMode !== 'manual') {
      room.electionVotes[p.playerId] = pickAutoVoteTarget(
        allCandidateIds,
        p.playerId,
        p.autoVoteMode
      );
    }
  }

  // If everyone had Auto-Vote enabled, finalize immediately
  if (checkAndFinalizeSharedElection(room, false)) {
    return;
  }

  // Hard 10-second server timeout so AFK players never block the room
  room.electionTimer = setTimeout(() => {
    room.electionTimer = null;
    if (!rooms[room.code] || !room.council.electionPending) return;
    const stillActive = Object.values(room.players).filter((p) => !p.state.gameOver);
    const ids = (room.council.candidates || buildElectionCandidates(room)).map((c) => c.id);
    for (const p of stillActive) {
      if (!room.electionVotes[p.playerId]) {
        room.electionVotes[p.playerId] = pickAutoVoteTarget(
          ids,
          p.playerId,
          p.autoVoteMode === 'random' ? 'random' : 'self'
        );
      }
    }
    checkAndFinalizeSharedElection(room, true);
    broadcastRoom(room);
  }, ELECTION_WINDOW_SECONDS * 1000 + 250);
}

function syncSharedEconomyToPlayers(room: Room) {
  for (const p of Object.values(room.players)) {
    p.state = {
      ...p.state,
      saturation: room.sharedSaturation,
      thirst: room.sharedThirst,
      wholesaleListings: room.sharedWholesaleListings,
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
      wholesaleListings: room.sharedWholesaleListings,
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
        bribedForElection: p.bribedRivals.includes(r.id),
      })),
    };
  }
}

function broadcastRoom(room: Room) {
  const allPlayers = Object.values(room.players);
  const activePlayers = allPlayers.filter((p) => !p.state.gameOver);

  const leaderboard = allPlayers.map((p) => ({
    socketId: p.playerId,
    name: p.connected ? p.name : `${p.name} (Offline)`,
    ready: p.ready,
    gameOver: p.state.gameOver,
    cityId: p.state.cityId,
    netWorth: getNetWorth(p.state),
    pendingCity: p.pendingTravel?.cityId ?? null,
  }));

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
    io.to(p.socketId).emit('room_update', {
      code: room.code,
      hostPlayerId: room.hostPlayerId,
      difficulty: room.difficulty,
      sandbox: room.sandbox,
      sandboxPolicy: room.sandboxPolicy,
      day: room.day,
      myPlayerId: p.playerId,
      myName: p.name,
      leaderboard,
      chatMessages: room.chatMessages,
      myState: p.state,
      myReady: p.ready,
      myPendingTravel: p.pendingTravel,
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
    netWorth: getNetWorth(p.state),
    frontLevel: p.state.frontLevel,
    bribedRivalIds: p.bribedRivals,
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
  }

  syncRoomCouncilToPlayers(room);
  return true;
}

function tryAdvanceRoomTurn(room: Room, force: boolean = false): boolean {
  const activePlayers = Object.values(room.players).filter(
    (p) => !p.state.gameOver
  );
  const everyoneReady =
    activePlayers.length > 0 &&
    !room.council.electionPending &&
    (force || activePlayers.every((p) => p.ready));

  if (!everyoneReady) return false;

  room.day += 1;

  for (let idx = 0; idx < activePlayers.length; idx++) {
    const p = activePlayers[idx];
    const travel = p.pendingTravel;
    const daysToStep = travel ? CITY_MAP[travel.cityId]?.travelDays ?? 1 : 1;

    p.state.saturation = room.sharedSaturation;
    p.state.thirst = room.sharedThirst;
    p.state.wholesaleListings = idx === 0 ? room.sharedWholesaleListings : [];
    p.state.council = {
      ...room.council,
      autoVoteMode: p.autoVoteMode,
      nextElectionDay: 999999,
      electionPending: false,
    };

    p.state = advanceDays(
      p.state,
      daysToStep,
      travel?.cityId,
      travel?.withBribe ?? false
    );

    room.sharedSaturation = p.state.saturation;
    room.sharedThirst = p.state.thirst || room.sharedThirst;
    if (idx === 0) {
      room.sharedWholesaleListings = p.state.wholesaleListings || [];
    }
    p.ready = false;
    p.pendingTravel = null;
  }

  if (activePlayers[0]) {
    room.rivals = activePlayers[0].state.rivals.map((r) => ({
      ...r,
      bribedForElection: false,
    }));
  }

  const humanGodfather = room.players[room.council.godfatherId];
  if (
    humanGodfather &&
    !humanGodfather.state.gameOver &&
    room.day <= room.council.marketTaxActiveUntil
  ) {
    const totalRivalWealth = room.rivals.reduce((sum, r) => sum + r.netWorth, 0);
    const tribute = Math.min(25000, Math.round(totalRivalWealth * 0.008));
    humanGodfather.state.dirtyCash += tribute;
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
        changed = true;
      }
    }

    const remainingIds = Object.keys(room.players);
    if (remainingIds.length === 0) {
      clearElectionTimer(room);
      delete rooms[code];
      continue;
    }

    if (changed) {
      if (!room.players[room.hostPlayerId]) {
        room.hostPlayerId = remainingIds[0];
      }
      if (room.council.electionPending) {
        room.council.candidates = buildElectionCandidates(room);
        checkAndFinalizeSharedElection(room);
      }
      tryAdvanceRoomTurn(room);
      broadcastRoom(room);
    }
  }
}, 30_000);

io.on('connection', (socket) => {
  console.log(`[+] Connected: ${socket.id}`);

  socket.on(
    'create_room',
    ({
      playerName,
      durationMode,
      difficulty,
      sandbox,
      sandboxPolicy,
      playerId,
    }: {
      playerName: string;
      durationMode: DurationMode;
      difficulty?: DifficultyLevel;
      sandbox?: boolean;
      sandboxPolicy?: SandboxPolicy;
      playerId?: string;
    }) => {
      const cleanName = playerName?.trim().slice(0, 24);
      if (!cleanName) {
        socket.emit('room_error', 'يجب إدخال اسم مستعار / Nickname is required');
        return;
      }

      const code = generateRoomCode();
      const pid = playerId?.trim() || generateFallbackPlayerId(socket.id);
      const seed = Math.floor(Date.now() % 1000000);
      const roomDiff = sanitizeDifficulty(difficulty);
      const initial = createInitialState(durationMode || '90d', seed, roomDiff);

      const room: Room = {
        code,
        hostPlayerId: pid,
        durationMode: durationMode || '90d',
        difficulty: roomDiff,
        sandbox: Boolean(sandbox),
        sandboxPolicy: sandboxPolicy === 'host_gm' ? 'host_gm' : 'open',
        seed,
        prngState: initial.prngState,
        day: 1,
        sharedSaturation: initial.saturation,
        sharedThirst: initial.thirst || {},
        sharedWholesaleListings: initial.wholesaleListings || [],
        rivals: initial.rivals,
        council: createInitialCouncil(),
        electionVotes: {},
        electionTimer: null,
        chatMessages: [],
        players: {
          [pid]: {
            playerId: pid,
            socketId: socket.id,
            connected: true,
            disconnectedAt: null,
            name: cleanName,
            ready: false,
            autoVoteMode: 'manual',
            pendingTravel: null,
            bribedRivals: [],
            state: initial,
          },
        },
      };

      syncRoomCouncilToPlayers(room);
      rooms[code] = room;
      socket.join(code);
      broadcastRoom(room);
    }
  );

  socket.on(
    'join_room',
    ({
      code,
      playerName,
      playerId,
    }: {
      code: string;
      playerName: string;
      playerId?: string;
    }) => {
      const cleanName = playerName?.trim().slice(0, 24);
      if (!cleanName) {
        socket.emit('room_error', 'يجب إدخال اسم مستعار / Nickname is required');
        return;
      }

      const cleanCode = code?.trim().toUpperCase();
      const room = rooms[cleanCode];
      if (!room) {
        socket.emit('room_error', 'الغرفة غير موجودة / Room not found');
        return;
      }

      const pid = playerId?.trim() || generateFallbackPlayerId(socket.id);

      if (room.players[pid]) {
        const existing = room.players[pid];
        existing.socketId = socket.id;
        existing.connected = true;
        existing.disconnectedAt = null;
        existing.name = cleanName;
        socket.join(cleanCode);
        syncRoomCouncilToPlayers(room);
        broadcastRoom(room);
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
      initial.wholesaleListings = room.sharedWholesaleListings;

      room.players[pid] = {
        playerId: pid,
        socketId: socket.id,
        connected: true,
        disconnectedAt: null,
        name: cleanName,
        ready: false,
        autoVoteMode: 'manual',
        pendingTravel: null,
        bribedRivals: [],
        state: initial,
      };

      if (room.council.electionPending) {
        room.council.candidates = buildElectionCandidates(room);
      }
      syncRoomCouncilToPlayers(room);

      socket.join(cleanCode);
      broadcastRoom(room);
    }
  );

  socket.on(
    'rejoin_room',
    ({ code, playerId }: { code: string; playerId: string }) => {
      const cleanCode = code?.trim().toUpperCase();
      const room = rooms[cleanCode];
      const slot = room?.players[playerId];
      if (!room || !slot) {
        socket.emit('room_error', 'انتهت صلاحية الغرفة / Room expired');
        return;
      }

      slot.socketId = socket.id;
      slot.connected = true;
      slot.disconnectedAt = null;
      socket.join(cleanCode);
      syncRoomCouncilToPlayers(room);
      broadcastRoom(room);
    }
  );

  socket.on(
    'leave_room',
    ({ code, playerId }: { code: string; playerId?: string }) => {
      const cleanCode = code?.trim().toUpperCase();
      const room = rooms[cleanCode];
      if (!room) return;

      const slot = findPlayerSlot(room, socket.id, playerId);
      if (!slot) return;

      delete room.players[slot.playerId];
      delete room.electionVotes[slot.playerId];
      socket.leave(cleanCode);

      const remainingIds = Object.keys(room.players);
      if (remainingIds.length === 0) {
        clearElectionTimer(room);
        delete rooms[cleanCode];
        return;
      }

      if (room.hostPlayerId === slot.playerId) {
        room.hostPlayerId = remainingIds[0];
      }

      if (room.council.electionPending) {
        room.council.candidates = buildElectionCandidates(room);
        checkAndFinalizeSharedElection(room);
      }
      tryAdvanceRoomTurn(room);
      syncRoomCouncilToPlayers(room);
      broadcastRoom(room);
    }
  );

  socket.on(
    'send_chat',
    ({ code, text, playerId }: { code: string; text: string; playerId?: string }) => {
      const room = rooms[code];
      if (!room) return;
      const slot = findPlayerSlot(room, socket.id, playerId);
      const cleanText = text?.trim().slice(0, 200);
      if (!slot || !cleanText) return;

      const now = new Date();
      const time = `${String(now.getHours()).padStart(2, '0')}:${String(
        now.getMinutes()
      ).padStart(2, '0')}`;

      room.chatMessages = [
        ...room.chatMessages,
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          sender: slot.name,
          text: cleanText,
          time,
        },
      ].slice(-50);

      broadcastRoom(room);
    }
  );

  socket.on(
    'player_action',
    ({
      code,
      type,
      payload,
      playerId,
    }: {
      code: string;
      type: string;
      payload?: any;
      playerId?: string;
    }) => {
      const room = rooms[code];
      if (!room) return;
      const slot = findPlayerSlot(room, socket.id, playerId);
      if (!slot) return;

      switch (type) {
        case 'buy':
          slot.state = buyCommodity(slot.state, payload.id, payload.qty);
          room.sharedSaturation = slot.state.saturation;
          room.sharedThirst = slot.state.thirst || room.sharedThirst;
          syncSharedEconomyToPlayers(room);
          break;
        case 'sell':
          slot.state = sellCommodity(slot.state, payload.id, payload.qty);
          room.sharedSaturation = slot.state.saturation;
          room.sharedThirst = slot.state.thirst || room.sharedThirst;
          syncSharedEconomyToPlayers(room);
          break;
        case 'stash_open_upgrade':
          slot.state = openOrUpgradeStashHouse(slot.state);
          break;
        case 'stash_hoard':
          slot.state = hoardMarketToStash(slot.state, payload.id, payload.qty);
          room.sharedSaturation = slot.state.saturation;
          room.sharedThirst = slot.state.thirst || room.sharedThirst;
          syncSharedEconomyToPlayers(room);
          break;
        case 'stash_deposit':
          slot.state = depositCargoToStash(slot.state, payload.id, payload.qty);
          break;
        case 'stash_withdraw':
          slot.state = withdrawStashToCargo(slot.state, payload.id, payload.qty);
          break;
        case 'stash_toggle_drip':
          slot.state = toggleStashDrip(slot.state, payload.id);
          break;
        case 'stash_peak_dump':
          slot.state = peakDumpStash(slot.state, payload.id);
          room.sharedSaturation = slot.state.saturation;
          room.sharedThirst = slot.state.thirst || room.sharedThirst;
          syncSharedEconomyToPlayers(room);
          break;
        case 'cartel_set_policy':
          slot.state = setCartelPolicy(slot.state, payload.policy);
          break;
        case 'buy_precursors':
          slot.state = buyPrecursors(slot.state, payload.drums);
          break;
        case 'wholesale_post':
          slot.state.wholesaleListings = room.sharedWholesaleListings;
          slot.state = postWholesaleListing(
            slot.state,
            payload.id,
            payload.qty,
            payload.tier,
            Boolean(payload.fromStash),
            slot.playerId,
            slot.name,
            slot.name
          );
          room.sharedWholesaleListings = slot.state.wholesaleListings || [];
          syncSharedEconomyToPlayers(room);
          break;
        case 'wholesale_buy': {
          const listing = room.sharedWholesaleListings.find(
            (l) => l.id === payload.listingId
          );
          if (!listing || listing.sellerId === slot.playerId) break;
          const prevQty = listing.qty;
          slot.state.wholesaleListings = room.sharedWholesaleListings;
          slot.state = buyWholesaleListing(slot.state, payload.listingId, payload.qty);
          room.sharedWholesaleListings = slot.state.wholesaleListings || [];
          room.sharedThirst = slot.state.thirst || room.sharedThirst;

          const updated = room.sharedWholesaleListings.find(
            (l) => l.id === payload.listingId
          );
          const boughtQty = prevQty - (updated ? updated.qty : 0);
          if (boughtQty > 0 && listing.isHuman && room.players[listing.sellerId]) {
            const sellerSlot = room.players[listing.sellerId];
            const rev = boughtQty * listing.unitPrice;
            const item = COMMODITY_MAP[listing.commodityId];
            sellerSlot.state = appendLog(
              {
                ...sellerSlot.state,
                dirtyCash: sellerSlot.state.dirtyCash + rev,
              },
              'success',
              `صفقة جملة P2P! اشترى ${slot.name} كمية ${boughtQty} ${
                item?.nameAr || ''
              } من عرضك مقابل $${rev.toLocaleString()}!`,
              `P2P Wholesale Sale! ${slot.name} bought ${boughtQty}x ${
                item?.nameEn || ''
              } from your lot for $${rev.toLocaleString()}!`
            );
          }
          syncSharedEconomyToPlayers(room);
          break;
        }
        case 'wholesale_cancel':
          slot.state.wholesaleListings = room.sharedWholesaleListings;
          slot.state = cancelWholesaleListing(
            slot.state,
            payload.listingId,
            slot.playerId
          );
          room.sharedWholesaleListings = slot.state.wholesaleListings || [];
          syncSharedEconomyToPlayers(room);
          break;
        case 'council_sabotage':
          slot.state.wholesaleListings = room.sharedWholesaleListings;
          slot.state = sabotageRivalSupply(slot.state, payload.rivalId);
          room.rivals = slot.state.rivals.map((r) => ({
            ...r,
            bribedForElection: false,
          }));
          room.sharedThirst = slot.state.thirst || room.sharedThirst;
          room.sharedWholesaleListings = slot.state.wholesaleListings || [];
          syncRoomCouncilToPlayers(room);
          break;
        case 'council_set_autovote': {
          const mode: AutoVoteMode =
            payload?.mode === 'self' || payload?.mode === 'random'
              ? payload.mode
              : 'manual';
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
              mode
            );
            checkAndFinalizeSharedElection(room, false);
          }
          break;
        }
        case 'sandbox_action': {
          if (!canUseSandbox(room, slot) || !payload?.action) break;
          const act = payload.action as SandboxAction;

          if (act.kind === 'fast_forward') {
            const steps = Math.max(1, Math.min(30, Math.round(act.days || 1)));
            for (let s = 0; s < steps; s++) {
              if (room.council.electionPending) break;
              if (!tryAdvanceRoomTurn(room, true)) break;
            }
            break;
          }

          if (act.kind === 'jump_election_eve') {
            const rawSteps = room.council.nextElectionDay - room.day - 1;
            const steps = Math.max(0, Math.min(30, rawSteps));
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
          }
          break;
        }
        case 'sandbox_force_turn': {
          if (!canUseSandbox(room, slot)) break;
          tryAdvanceRoomTurn(room, true);
          break;
        }
        case 'pay_debt':
          slot.state = payDebt(slot.state, payload.amount);
          break;
        case 'emergency_loan':
          slot.state = takeEmergencyLoan(slot.state);
          break;
        case 'street_hustle':
          slot.state = doStreetHustle(slot.state);
          break;
        case 'asset_build':
          slot.state = buildAsset(slot.state, payload.typeId, payload.cityId);
          break;
        case 'asset_upgrade':
          slot.state = upgradeAsset(slot.state, payload.assetId);
          break;
        case 'asset_switch_commodity':
          slot.state = switchAssetCommodity(
            slot.state,
            payload.assetId,
            payload.commodityId
          );
          break;
        case 'asset_set_method':
          slot.state = setAssetMethod(slot.state, payload.assetId, payload.method);
          break;
        case 'asset_set_contract':
          slot.state = setAssetContract(slot.state, payload.assetId, payload.contract);
          break;
        case 'asset_toggle_mothball':
          slot.state = toggleMothballAsset(slot.state, payload.assetId);
          break;
        case 'asset_assign_garrison':
          slot.state = assignAssetGarrison(slot.state, payload.assetId, payload.delta);
          break;
        case 'asset_collect':
          slot.state = collectAssetOutput(slot.state, payload.assetId);
          break;
        case 'asset_liquidate':
          slot.state = liquidateAsset(slot.state, payload.assetId);
          break;
        case 'council_lobby': {
          const prevBribed = slot.bribedRivals.includes(payload.rivalId);
          slot.state = lobbyRival(slot.state, payload.rivalId);
          const nowBribed = slot.state.rivals.find(
            (r) => r.id === payload.rivalId
          )?.bribedForElection;
          if (!prevBribed && nowBribed) {
            slot.bribedRivals.push(payload.rivalId);
            room.rivals = room.rivals.map((r) =>
              r.id === payload.rivalId
                ? { ...r, relation: Math.min(100, r.relation + 30) }
                : r
            );
            syncRoomCouncilToPlayers(room);
          }
          break;
        }
        case 'council_decree': {
          const prevCooldown = slot.state.council.decreeCooldownUntil;
          slot.state.wholesaleListings = room.sharedWholesaleListings;
          slot.state = issueGodfatherDecree(
            slot.state,
            payload.decree,
            payload.targetRivalId,
            slot.playerId
          );
          if (slot.state.council.decreeCooldownUntil !== prevCooldown) {
            room.council = {
              ...room.council,
              decreeCooldownUntil: room.day + 3,
              marketTaxActiveUntil:
                payload.decree === 'market_tax'
                  ? room.day + 5
                  : room.council.marketTaxActiveUntil,
              nextElectionDay:
                payload.decree === 'martial_law'
                  ? room.council.nextElectionDay + 5
                  : room.council.nextElectionDay,
            };
            room.rivals = slot.state.rivals.map((r) => ({
              ...r,
              bribedForElection: false,
            }));
            room.sharedThirst = slot.state.thirst || room.sharedThirst;
            room.sharedWholesaleListings = slot.state.wholesaleListings || [];
            syncRoomCouncilToPlayers(room);
          }
          break;
        }
        case 'council_vote': {
          if (
            room.council.electionPending &&
            !slot.state.gameOver &&
            !room.electionVotes[slot.playerId]
          ) {
            room.electionVotes[slot.playerId] = payload.candidateId;
            checkAndFinalizeSharedElection(room, false);
          }
          break;
        }
        case 'force_tally_election': {
          if (room.council.electionPending) {
            checkAndFinalizeSharedElection(room, true);
          }
          break;
        }
        case 'launder':
          slot.state = launderMoney(slot.state, payload.amount);
          break;
        case 'upgrade_front':
          slot.state = upgradeFront(slot.state);
          break;
        case 'upgrade_cargo':
          slot.state = upgradeCargo(slot.state);
          break;
        case 'gang':
          slot.state = gangAction(slot.state, payload.action);
          break;
        case 'bank_deposit':
          slot.state = depositChecking(slot.state, payload.amount);
          break;
        case 'bank_withdraw':
          slot.state = withdrawChecking(slot.state, payload.amount);
          break;
        case 'bank_open_cd':
          slot.state = openCD(slot.state, payload.amount, payload.termDays);
          break;
        case 'bank_break_cd':
          slot.state = breakCD(slot.state, payload.id);
          break;
        case 'bank_buy_bond':
          slot.state = buyBond(slot.state, payload.kind, payload.amount);
          break;
        case 'bank_sell_bond':
          slot.state = sellBondEarly(slot.state, payload.id);
          break;
        case 'bank_unlock_offshore':
          slot.state = unlockOffshore(slot.state);
          break;
        case 'bank_deposit_offshore':
          slot.state = depositOffshore(slot.state, payload.amount);
          break;
        case 'bank_withdraw_offshore':
          slot.state = withdrawOffshore(slot.state, payload.amount);
          break;
        case 'raid_choice': {
          const res = resolveRaidChoice(slot.state, payload.choice);
          slot.state = appendLog(res.nextState, res.logType, res.ar, res.en);
          break;
        }
        case 'trial_choice': {
          const res = resolveTrialChoice(
            slot.state,
            payload.choice,
            payload.targetRivalId
          );
          slot.state = appendLog(res.nextState, res.logType, res.ar, res.en);
          if (payload.choice === 'flip' && payload.targetRivalId) {
            room.rivals = slot.state.rivals.map((r) => ({
              ...r,
              bribedForElection: false,
            }));
            syncRoomCouncilToPlayers(room);
          }
          break;
        }
        case 'queue_travel':
          if (
            !room.council.electionPending &&
            !slot.state.activeRaid &&
            !slot.state.activeTrial &&
            !slot.state.gameOver
          ) {
            slot.pendingTravel = {
              cityId: payload.cityId,
              withBribe: !!payload.withBribe,
            };
            slot.ready = true;
          }
          break;
        case 'toggle_ready':
          if (
            !room.council.electionPending &&
            !slot.state.activeRaid &&
            !slot.state.activeTrial &&
            !slot.state.gameOver
          ) {
            slot.ready = !slot.ready;
          }
          break;
      }

      tryAdvanceRoomTurn(room);
      broadcastRoom(room);
    }
  );

  socket.on('disconnect', () => {
    for (const room of Object.values(rooms)) {
      const slot = Object.values(room.players).find((p) => p.socketId === socket.id);
      if (slot) {
        slot.connected = false;
        slot.disconnectedAt = Date.now();
        broadcastRoom(room);
      }
    }
  });
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`Black Ledger Multiplayer Server running on http://localhost:${PORT}`);
});