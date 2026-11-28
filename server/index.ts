import express from 'express';
import http from 'http';
import cors from 'cors';
import { Server } from 'socket.io';
import {
  CouncilRival,
  CouncilState,
  DurationMode,
  ElectionCandidate,
  GameState,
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
  createInitialCouncil,
  createInitialRivals,
  issueGodfatherDecree,
  lobbyRival,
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
import { resolveRaidChoice, resolveTrialChoice } from '../src/engine/combat';
import { generateCityPrices, getNetWorth } from '../src/engine/market';
import { CITY_MAP } from '../src/data/cities';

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
  socketId: string;
  name: string;
  ready: boolean;
  pendingTravel: { cityId: string; withBribe: boolean } | null;
  bribedRivals: string[];
  state: GameState;
}

interface Room {
  code: string;
  durationMode: DurationMode;
  seed: number;
  prngState: number;
  day: number;
  sharedSaturation: GameState['saturation'];
  rivals: CouncilRival[];
  council: CouncilState;
  electionVotes: Record<string, string>; // voterSocketId -> candidateId
  chatMessages: ChatMessage[];
  players: Record<string, PlayerSlot>;
}

const rooms: Record<string, Room> = {};

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'BL-';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function buildElectionCandidates(room: Room): ElectionCandidate[] {
  const humans: ElectionCandidate[] = Object.values(room.players).map((p) => ({
    id: p.socketId,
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

function syncRoomCouncilToPlayers(room: Room) {
  for (const p of Object.values(room.players)) {
    p.state.council = { ...room.council };
    p.state.rivals = room.rivals.map((r) => ({
      ...r,
      bribedForElection: p.bribedRivals.includes(r.id),
    }));
  }
}

function broadcastRoom(room: Room) {
  const leaderboard = Object.values(room.players).map((p) => ({
    socketId: p.socketId,
    name: p.name,
    ready: p.ready,
    cityId: p.state.cityId,
    netWorth: getNetWorth(p.state),
    pendingCity: p.pendingTravel?.cityId ?? null,
  }));

  for (const p of Object.values(room.players)) {
    io.to(p.socketId).emit('room_update', {
      code: room.code,
      day: room.day,
      leaderboard,
      chatMessages: room.chatMessages,
      myState: p.state,
      myReady: p.ready,
      myPendingTravel: p.pendingTravel,
      myVoteSubmitted: Boolean(room.electionVotes[p.socketId]),
    });
  }
}

function syncSharedSaturationToAll(room: Room) {
  for (const p of Object.values(room.players)) {
    p.state.saturation = room.sharedSaturation;
    const { prices, nextPrng } = generateCityPrices(
      p.state.cityId,
      room.sharedSaturation,
      p.state.prices,
      p.state.prngState,
      p.state.difficulty
    );
    p.state.prices = prices;
    p.state.prngState = nextPrng;
  }
}

function checkAndFinalizeSharedElection(room: Room) {
  if (!room.council.electionPending) return;
  const allPlayers = Object.values(room.players);
  if (allPlayers.length === 0) return;

  const everyoneVoted = allPlayers.every((p) => Boolean(room.electionVotes[p.socketId]));
  if (!everyoneVoted) return;

  const humanPlayers = allPlayers.map((p) => ({
    socketId: p.socketId,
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

  for (const p of allPlayers) {
    p.bribedRivals = [];
    p.state = appendLog(
      p.state,
      room.council.godfatherId === p.socketId ? 'success' : 'rival',
      `نتيجة الانتخابات: ${room.council.lastElectionSummaryAr}`,
      `Election Result: ${room.council.lastElectionSummaryEn}`
    );
  }

  syncRoomCouncilToPlayers(room);
}

io.on('connection', (socket) => {
  console.log(`[+] Connected: ${socket.id}`);

  socket.on(
    'create_room',
    ({ playerName, durationMode }: { playerName: string; durationMode: DurationMode }) => {
      const code = generateRoomCode();
      const seed = Math.floor(Date.now() % 1000000);
      const initial = createInitialState(durationMode || '90d', seed);

      const room: Room = {
        code,
        durationMode: durationMode || '90d',
        seed,
        prngState: initial.prngState,
        day: 1,
        sharedSaturation: initial.saturation,
        rivals: createInitialRivals(),
        council: createInitialCouncil(),
        electionVotes: {},
        chatMessages: [],
        players: {
          [socket.id]: {
            socketId: socket.id,
            name: playerName?.trim() || 'Boss 1',
            ready: false,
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
    ({ code, playerName }: { code: string; playerName: string }) => {
      const cleanCode = code?.trim().toUpperCase();
      const room = rooms[cleanCode];
      if (!room) {
        socket.emit('room_error', 'الغرفة غير موجودة / Room not found');
        return;
      }

      const initial = createInitialState(
        room.durationMode,
        room.seed + Object.keys(room.players).length * 17
      );
      initial.day = room.day;
      initial.saturation = room.sharedSaturation;

      room.players[socket.id] = {
        socketId: socket.id,
        name: playerName?.trim() || `Boss ${Object.keys(room.players).length + 1}`,
        ready: false,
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

  socket.on('send_chat', ({ code, text }: { code: string; text: string }) => {
    const room = rooms[code];
    const slot = room?.players[socket.id];
    const cleanText = text?.trim().slice(0, 200);
    if (!room || !slot || !cleanText) return;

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
  });

  socket.on(
    'player_action',
    ({ code, type, payload }: { code: string; type: string; payload?: any }) => {
      const room = rooms[code];
      const slot = room?.players[socket.id];
      if (!room || !slot) return;

      let s = slot.state;

      switch (type) {
        case 'buy':
          s = buyCommodity(s, payload.id, payload.qty);
          room.sharedSaturation = s.saturation;
          break;
        case 'sell':
          s = sellCommodity(s, payload.id, payload.qty);
          room.sharedSaturation = s.saturation;
          break;
        case 'pay_debt':
          s = payDebt(s, payload.amount);
          break;
        case 'emergency_loan':
          s = takeEmergencyLoan(s);
          break;
        case 'street_hustle':
          s = doStreetHustle(s);
          break;
        case 'council_lobby': {
          const prevBribed = slot.bribedRivals.includes(payload.rivalId);
          s = lobbyRival(s, payload.rivalId);
          const nowBribed = s.rivals.find((r) => r.id === payload.rivalId)?.bribedForElection;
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
          const prevCooldown = room.council.decreeCooldownUntil;
          s = issueGodfatherDecree(s, payload.decree, payload.targetRivalId, socket.id);
          if (s.council.decreeCooldownUntil !== prevCooldown) {
            room.council = { ...s.council };
            room.rivals = s.rivals.map((r) => ({ ...r, bribedForElection: false }));
            syncRoomCouncilToPlayers(room);
          }
          break;
        }
        case 'council_vote': {
          if (room.council.electionPending && !room.electionVotes[socket.id]) {
            room.electionVotes[socket.id] = payload.candidateId;
            checkAndFinalizeSharedElection(room);
          }
          break;
        }
        case 'launder':
          s = launderMoney(s, payload.amount);
          break;
        case 'upgrade_front':
          s = upgradeFront(s);
          break;
        case 'upgrade_cargo':
          s = upgradeCargo(s);
          break;
        case 'gang':
          s = gangAction(s, payload.action);
          break;
        case 'bank_deposit':
          s = depositChecking(s, payload.amount);
          break;
        case 'bank_withdraw':
          s = withdrawChecking(s, payload.amount);
          break;
        case 'bank_open_cd':
          s = openCD(s, payload.amount, payload.termDays);
          break;
        case 'bank_break_cd':
          s = breakCD(s, payload.id);
          break;
        case 'bank_buy_bond':
          s = buyBond(s, payload.kind, payload.amount);
          break;
        case 'bank_sell_bond':
          s = sellBondEarly(s, payload.id);
          break;
        case 'bank_unlock_offshore':
          s = unlockOffshore(s);
          break;
        case 'bank_deposit_offshore':
          s = depositOffshore(s, payload.amount);
          break;
        case 'bank_withdraw_offshore':
          s = withdrawOffshore(s, payload.amount);
          break;
        case 'raid_choice': {
          const res = resolveRaidChoice(s, payload.choice);
          s = appendLog(res.nextState, res.logType, res.ar, res.en);
          break;
        }
        case 'trial_choice': {
          const res = resolveTrialChoice(s, payload.choice, payload.targetRivalId);
          s = appendLog(res.nextState, res.logType, res.ar, res.en);
          if (payload.choice === 'flip' && payload.targetRivalId) {
            room.rivals = s.rivals.map((r) => ({ ...r, bribedForElection: false }));
            syncRoomCouncilToPlayers(room);
          }
          break;
        }
        case 'queue_travel':
          if (!room.council.electionPending && !s.activeRaid && !s.activeTrial && !s.gameOver) {
            slot.pendingTravel = {
              cityId: payload.cityId,
              withBribe: !!payload.withBribe,
            };
            slot.ready = true;
          }
          break;
        case 'toggle_ready':
          if (!room.council.electionPending && !s.activeRaid && !s.activeTrial && !s.gameOver) {
            slot.ready = !slot.ready;
          }
          break;
      }

      slot.state = s;

      const allPlayers = Object.values(room.players);
      const everyoneReady =
        allPlayers.length > 0 &&
        !room.council.electionPending &&
        allPlayers.every((p) => p.ready);

      if (everyoneReady) {
        room.day += 1;

        for (const p of allPlayers) {
          const travel = p.pendingTravel;
          const daysToStep = travel ? (CITY_MAP[travel.cityId]?.travelDays ?? 1) : 1;
          p.state.saturation = room.sharedSaturation;
          // Prevent solo election trigger inside player state; room controls shared elections
          p.state.council = { ...room.council, nextElectionDay: 999999, electionPending: false };
          p.state = advanceDays(
            p.state,
            daysToStep,
            travel?.cityId,
            travel?.withBribe ?? false
          );
          room.sharedSaturation = p.state.saturation;
          p.ready = false;
          p.pendingTravel = null;
        }

        // Canonical shared rivals from first player's tick
        if (allPlayers[0]) {
          room.rivals = allPlayers[0].state.rivals.map((r) => ({
            ...r,
            bribedForElection: false,
          }));
        }

        // Human Godfather Market Tax tribute
        const humanGodfather = room.players[room.council.godfatherId];
        if (humanGodfather && room.day <= room.council.marketTaxActiveUntil) {
          const totalRivalWealth = room.rivals.reduce((sum, r) => sum + r.netWorth, 0);
          const tribute = Math.min(25000, Math.round(totalRivalWealth * 0.008));
          humanGodfather.state.dirtyCash += tribute;
        }

        // Trigger Shared Multiplayer Election on Election Day
        if (room.day >= room.council.nextElectionDay && !room.council.electionPending) {
          room.council.electionPending = true;
          room.council.candidates = buildElectionCandidates(room);
          room.electionVotes = {};
          for (const p of allPlayers) {
            p.state = appendLog(
              p.state,
              'info',
              'حان موعد انتخابات مجلس العرّاب المشتركة! أدلِ بصوتك الآن.',
              'Shared Godfather Election Day! Cast your vote now.'
            );
          }
        }

        syncSharedSaturationToAll(room);
        syncRoomCouncilToPlayers(room);
      }

      broadcastRoom(room);
    }
  );

  socket.on('disconnect', () => {
    for (const [code, room] of Object.entries(rooms)) {
      if (room.players[socket.id]) {
        delete room.players[socket.id];
        delete room.electionVotes[socket.id];
        if (Object.keys(room.players).length === 0) {
          delete rooms[code];
        } else {
          if (room.council.electionPending) {
            room.council.candidates = buildElectionCandidates(room);
            checkAndFinalizeSharedElection(room);
          }
          broadcastRoom(room);
        }
      }
    }
  });
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`🚀 Black Ledger Multiplayer Server running on http://localhost:${PORT}`);
});