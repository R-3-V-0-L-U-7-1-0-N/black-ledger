import express from 'express';
import http from 'http';
import cors from 'cors';
import { Server } from 'socket.io';
import { DurationMode, GameState } from '../src/engine/types';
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
  castElectionVote,
  issueGodfatherDecree,
  lobbyRival,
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
import { resolveRaidChoice } from '../src/engine/combat';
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
  state: GameState;
}

interface Room {
  code: string;
  durationMode: DurationMode;
  seed: number;
  day: number;
  sharedSaturation: GameState['saturation'];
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
      p.state.prngState
    );
    p.state.prices = prices;
    p.state.prngState = nextPrng;
  }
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
        day: 1,
        sharedSaturation: initial.saturation,
        chatMessages: [],
        players: {
          [socket.id]: {
            socketId: socket.id,
            name: playerName?.trim() || 'Boss 1',
            ready: false,
            pendingTravel: null,
            state: initial,
          },
        },
      };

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
        state: initial,
      };

      socket.join(cleanCode);
      broadcastRoom(room);
    }
  );

  socket.on(
    'send_chat',
    ({ code, text }: { code: string; text: string }) => {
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
    }
  );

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
        case 'council_lobby':
          s = lobbyRival(s, payload.rivalId);
          break;
        case 'council_decree':
          s = issueGodfatherDecree(s, payload.decree, payload.targetRivalId);
          break;
        case 'council_vote':
          s = castElectionVote(s, payload.candidateId);
          break;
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
        case 'queue_travel':
          slot.pendingTravel = {
            cityId: payload.cityId,
            withBribe: !!payload.withBribe,
          };
          slot.ready = true;
          break;
        case 'toggle_ready':
          slot.ready = !slot.ready;
          break;
      }

      slot.state = s;

      const allPlayers = Object.values(room.players);
      const everyoneReady = allPlayers.length > 0 && allPlayers.every((p) => p.ready);

      if (everyoneReady) {
        room.day += 1;
        for (const p of allPlayers) {
          const travel = p.pendingTravel;
          const daysToStep = travel ? (CITY_MAP[travel.cityId]?.travelDays ?? 1) : 1;
          p.state.saturation = room.sharedSaturation;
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
        syncSharedSaturationToAll(room);
      }

      broadcastRoom(room);
    }
  );

  socket.on('disconnect', () => {
    for (const [code, room] of Object.entries(rooms)) {
      if (room.players[socket.id]) {
        delete room.players[socket.id];
        if (Object.keys(room.players).length === 0) {
          delete rooms[code];
        } else {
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