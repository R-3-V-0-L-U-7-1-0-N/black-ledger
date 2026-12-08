import crypto from 'crypto';
import type { Server } from 'socket.io';
import { CITY_MAP } from '../src/data/cities';
import { getParamilitaryCouncilInfluence } from '../src/data/upgrades';
import {
  COUNCIL_CONSTANTS,
  ELECTION_WINDOW_SECONDS,
  pickAutoVoteTarget,
  resolveMultiplayerElection,
} from '../src/engine/council';
import { isLayingLow } from '../src/engine/heatOps';
import { recordLedger } from '../src/engine/ledger';
import {
  doesCustomsBribeApply,
  getCustomsBribeCost,
  getHeatEffects,
  getNetWorth,
  isCrossBorderRoute,
} from '../src/engine/market';
import { formatUsd, safeNonNeg } from '../src/engine/mathGuards';
import { awardReputation, getReputationEffects } from '../src/engine/reputation';
import {
  RoomGovernanceState,
  getPlayerRole,
  isRoomManager,
  normalizeAdminIds,
  normalizeKickedIds,
  pickSuccessorHost,
} from '../src/engine/roomGovernance';
import { advanceDays, appendLog, spendCash } from '../src/engine/turnProcessor';
import { ElectionCandidate } from '../src/engine/types';
import { getPlayerUnderworldAlignment } from '../src/engine/underworld';
import { isWantedNoFlyActive } from '../src/engine/wanted';
import { StructuredLogger } from './logger';
import { RoomStore } from './store';
import {
  ElectionStatusPayload,
  PlayerSlot,
  PublicLeaderboardEntry,
  Room,
  RoomUpdatePayload,
  SerializedRoom,
} from './types';

export const ROOM_SYNC_CONSTANTS = {
  maxRooms: 200,
  maxPlayersPerRoom: 12,
  disconnectGraceMs: 5 * 60 * 1000,
  sweepIntervalMs: 30_000,
  maxChatMessages: 50,
  maxKickedIpHashes: 100,
  electionTimerMinDelayMs: 250,
  electionTimerGraceMs: 250,
} as const;

export function serializeRoom(room: Room): SerializedRoom {
  const { electionTimer: _ignored, ...rest } = room;
  return rest;
}

export function generateRoomCode(existingRooms: Record<string, Room>): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = 'BL-';
    for (let i = 0; i < 4; i++) {
      code += chars[crypto.randomInt(0, chars.length)];
    }
    if (!existingRooms[code]) return code;
  }
  return `BL-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
}

export function generateFallbackPlayerId(): string {
  return `pl-${crypto.randomBytes(6).toString('hex')}`;
}

export function clearGhostGodfather(room: Room, removedPlayerId: string): void {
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

export function getRoomGov(room: Room): RoomGovernanceState {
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

export function applyRoomGov(room: Room, next: RoomGovernanceState): void {
  room.hostPlayerId = next.hostPlayerId;
  room.adminPlayerIds = next.adminPlayerIds;
  room.isLocked = next.isLocked;
  room.kickedPlayerIds = next.kickedPlayerIds;
}

export function purgePlayerListings(room: Room, playerId: string): void {
  room.sharedWholesaleListings = (room.sharedWholesaleListings || []).filter(
    (l) => !(l.isHuman && l.sellerId === playerId)
  );
  room.sharedGlobalBulkListings = (room.sharedGlobalBulkListings || []).filter(
    (l) => !(l.isHuman && l.sellerId === playerId)
  );
}

export function canUseSandbox(room: Room, slot: PlayerSlot): boolean {
  if (!room.sandbox) return false;
  if (room.sandboxPolicy === 'open') return true;
  return isRoomManager(getRoomGov(room), slot.playerId);
}

export function clearElectionTimer(room: Room): void {
  if (room.electionTimer) {
    clearTimeout(room.electionTimer);
    room.electionTimer = null;
  }
}

export function buildElectionCandidates(room: Room): ElectionCandidate[] {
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

export function syncSharedEconomyToPlayers(room: Room): void {
  for (const p of Object.values(room.players)) {
    p.state = {
      ...p.state,
      saturation: room.sharedSaturation,
      thirst: room.sharedThirst,
      ...(room.sharedMarketControl ? { marketControl: room.sharedMarketControl } : {}),
      wholesaleListings: room.sharedWholesaleListings,
      ...(room.sharedGlobalBulkListings
        ? {
            bulkMarket: {
              ...(p.state.bulkMarket || { tenders: [], lastRefreshDay: 0, completedCount: 0 }),
              globalListings: room.sharedGlobalBulkListings,
            },
          }
        : {}),
      mapEvents: room.sharedMapEvents || [],
    };
  }
}

export function syncCityMarketDeltaToOthers(
  room: Room,
  actorId: string,
  cityId: string,
  commodityId: string,
  stockConsumed: number,
  demandConsumed: number
): void {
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

export function syncRoomCouncilToPlayers(room: Room): void {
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
      ...(room.sharedGlobalBulkListings
        ? {
            bulkMarket: {
              ...(p.state.bulkMarket || { tenders: [], lastRefreshDay: 0, completedCount: 0 }),
              globalListings: room.sharedGlobalBulkListings,
            },
          }
        : {}),
      ...(room.syndicateWorld ? { syndicateWorld: room.syndicateWorld } : {}),
      ...(room.warfare ? { warfare: room.warfare } : {}),
      mapEvents: room.sharedMapEvents || [],
      council: {
        ...room.council,
        autoVoteMode: p.autoVoteMode,
        nextElectionDay: p.state.day + daysToElection,
        decreeCooldownUntil: p.state.day + cooldownRemaining,
        marketTaxActiveUntil: marketTaxRemaining > 0 ? p.state.day + marketTaxRemaining : 0,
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

/**
 * Pure per-player `room_update` payload builder (directly testable security redaction):
 * - Redacts rival `pendingCity` (no pre-turn destination leaks)
 * - Redacts rival human `origAvgCost` from wholesaleListings (S3-03)
 * - Masks `prngState` & `seed` on non-sandbox rooms (P3-07)
 */
export function buildPlayerRoomUpdatePayload(
  room: Room,
  player: PlayerSlot,
  baseLeaderboard: PublicLeaderboardEntry[],
  electionStatus: ElectionStatusPayload
): RoomUpdatePayload {
  const gov = getRoomGov(room);
  const playerLeaderboard = baseLeaderboard.map((entry) =>
    entry.socketId === player.playerId ? entry : { ...entry, pendingCity: null }
  );
  const redactedLots = (player.state.wholesaleListings || []).map((l) =>
    l.isHuman && l.sellerId !== player.playerId ? { ...l, origAvgCost: undefined } : l
  );
  const redactedGlobalBulk = (player.state.bulkMarket?.globalListings || []).map((g) =>
    g.isHuman && g.sellerId !== player.playerId ? { ...g, origAvgCost: undefined } : g
  );
  // BUG-010 Fix: Trim wire payload ledger entries (latest 60) & pagerLog (latest 30) so room_update stays compact (<45KB)
  const compactLedger = player.state.ledger
    ? {
        ...player.state.ledger,
        entries: player.state.ledger.entries.slice(0, 60),
        dailySnapshots: player.state.ledger.dailySnapshots?.slice(-30),
      }
    : undefined;
  const compactState = {
    ...player.state,
    wholesaleListings: redactedLots,
    ...(player.state.bulkMarket
      ? { bulkMarket: { ...player.state.bulkMarket, globalListings: redactedGlobalBulk } }
      : {}),
    ...(compactLedger ? { ledger: compactLedger } : {}),
    pagerLog: (player.state.pagerLog || []).slice(0, 30),
  };
  const myState = room.sandbox
    ? compactState
    : { ...compactState, prngState: 0, seed: 0 };

  return {
    code: room.code,
    hostPlayerId: gov.hostPlayerId,
    adminPlayerIds: gov.adminPlayerIds,
    isLocked: gov.isLocked,
    hasPassword: gov.hasPassword,
    difficulty: room.difficulty,
    gameMode: room.gameMode || 'tycoon',
    sandbox: room.sandbox,
    sandboxPolicy: room.sandboxPolicy,
    day: room.day,
    myPlayerId: player.playerId,
    myName: player.name,
    leaderboard: playerLeaderboard,
    chatMessages: room.chatMessages,
    myState,
    myReady: player.ready,
    myInTransitOrCustody: Boolean(player.inTransit) || (player.inCustodyDaysLeft ?? 0) > 0,
    myPendingTravel: player.inTransit
      ? { cityId: player.inTransit.cityId, withBribe: player.inTransit.withBribe }
      : player.pendingTravel,
    myVoteSubmitted: Boolean(room.electionVotes[player.playerId]),
    electionStatus,
  };
}

export interface RoomSyncController {
  persistRoom(room: Room): void;
  removeRoom(code: string): void;
  broadcastRoom(room: Room): void;
  armElectionDeadlineTimer(room: Room, delayMs: number): void;
  startSharedElection(room: Room): void;
  checkAndFinalizeSharedElection(room: Room, skipDisconnected?: boolean): boolean;
  tryAdvanceRoomTurn(room: Room, force?: boolean): boolean;
  sweepDisconnectedPlayers(): void;
}

export function createRoomSyncController(deps: {
  io: Server;
  rooms: Record<string, Room>;
  roomStore: RoomStore;
  logger: StructuredLogger;
}): RoomSyncController {
  const { io, rooms, roomStore, logger } = deps;

  const persistRoom = (room: Room): void => {
    roomStore.scheduleSave(room.code, serializeRoom(room));
  };

  const removeRoom = (code: string): void => {
    const room = rooms[code];
    if (room) {
      clearElectionTimer(room);
      delete rooms[code];
    }
    roomStore.deleteRoom(code).catch((err) => {
      logger.error('Failed to delete room from persistence', { code, err });
    });
  };

  const broadcastRoom = (room: Room): void => {
    const allPlayers = Object.values(room.players);
    const activePlayers = allPlayers.filter((p) => !p.state.gameOver);
    const gov = getRoomGov(room);

    const baseLeaderboard: PublicLeaderboardEntry[] = allPlayers.map((p) => {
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
    const pendingPlayers = activePlayers.filter((p) => !room.electionVotes[p.playerId]);
    const electionStatus: ElectionStatusPayload = {
      pending: room.council.electionPending,
      votedPlayerIds,
      totalHumans: activePlayers.length,
      pendingNames: pendingPlayers.map((p) => p.name),
      disconnectedPendingNames: pendingPlayers.filter((p) => !p.connected).map((p) => p.name),
      deadlineTs: room.council.electionDeadlineTs ?? null,
    };

    for (const p of allPlayers) {
      if (!p.connected) continue;
      io.to(p.socketId).emit(
        'room_update',
        buildPlayerRoomUpdatePayload(room, p, baseLeaderboard, electionStatus)
      );
    }
  };

  const checkAndFinalizeSharedElection = (
    room: Room,
    skipDisconnected: boolean = false
  ): boolean => {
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
    if (!requiredVoters.every((p) => Boolean(room.electionVotes[p.playerId]))) return false;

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
          COUNCIL_CONSTANTS.electionWinRp,
          'الفوز بانتخابات مجلس العرّاب المشتركة!',
          'Won the Shared Godfather Council Election!',
          { actorId: p.playerId }
        );
        p.state = awardReputation(
          p.state,
          COUNCIL_CONSTANTS.firstGodfatherMilestoneRp,
          'إنجاز: تنصيبك عرّابًا للمرة الأولى',
          'Milestone: First Godfather Election Victory',
          { milestoneKey: 'first_godfather', actorId: p.playerId }
        );
      }
    }

    syncRoomCouncilToPlayers(room);
    return true;
  };

  const armElectionDeadlineTimer = (room: Room, delayMs: number): void => {
    clearElectionTimer(room);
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
            p.autoVoteMode === 'random' ? 'random' : 'self',
            room.prngState ^ room.day
          );
        }
      }
      checkAndFinalizeSharedElection(room, true);
      persistRoom(room);
      broadcastRoom(room);
    }, Math.max(ROOM_SYNC_CONSTANTS.electionTimerMinDelayMs, delayMs));
  };

  const startSharedElection = (room: Room): void => {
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

    if (checkAndFinalizeSharedElection(room, false)) return;
    armElectionDeadlineTimer(
      room,
      ELECTION_WINDOW_SECONDS * 1000 + ROOM_SYNC_CONSTANTS.electionTimerGraceMs
    );
  };

  const tryAdvanceRoomTurn = (room: Room, force: boolean = false): boolean => {
    const activePlayers = Object.values(room.players).filter((p) => !p.state.gameOver);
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
        const availFunds =
          safeNonNeg(p.state.dirtyCash) +
          safeNonNeg(p.state.cleanCash) +
          safeNonNeg(p.state.bank?.checking);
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
                  detailAr: `تذكرة $${formatUsd(dest.travelCost)}${bribeCost > 0 ? ` • رشوة جمارك $${formatUsd(bribeCost)}` : ''}`,
                  detailEn: `Ticket $${formatUsd(dest.travelCost)}${bribeCost > 0 ? ` • Customs bribe $${formatUsd(bribeCost)}` : ''}`,
                  severity: 'neutral',
                },
                bribeCost > 0 ? { totalFinesAndBribes: bribeCost } : undefined
              );
            }
            p.state = appendLog(
              p.state,
              'info',
              `انطلقت رحلتك إلى ${dest.nameAr} (خصم $${formatUsd(upfrontFare)} مقدمًا • الوصول بعد ${tDays - 1} يوم).`,
              `Departed toward ${dest.nameEn} ($${formatUsd(upfrontFare)} paid upfront • arriving in ${tDays - 1}d).`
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
      if (room.sharedGlobalBulkListings && p.state.bulkMarket) {
        p.state.bulkMarket = { ...p.state.bulkMarket, globalListings: room.sharedGlobalBulkListings };
      }
      if (room.syndicateWorld) {
        p.state.syndicateWorld = room.syndicateWorld;
      }
      if (room.warfare) {
        p.state.warfare = room.warfare;
      }
      p.state.rivals = room.rivals.map((r) => ({
        ...r,
        relation:
          p.rivalRelations && typeof p.rivalRelations[r.id] === 'number'
            ? p.rivalRelations[r.id]
            : r.relation,
        bribedForElection: p.bribedRivals.includes(r.id),
      }));
      p.state.mapEvents = room.sharedMapEvents || [];
      p.state.council = {
        ...room.council,
        autoVoteMode: p.autoVoteMode,
        nextElectionDay: 999999,
        electionPending: false,
      };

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
      if (p.state.bulkMarket?.globalListings) {
        room.sharedGlobalBulkListings = p.state.bulkMarket.globalListings;
      }
      if (idx === 0) {
        room.sharedMapEvents = p.state.mapEvents || [];
        if (p.state.syndicateWorld) {
          room.syndicateWorld = p.state.syndicateWorld;
        }
        if (p.state.warfare) {
          room.warfare = p.state.warfare;
        }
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
      const totalRivalWealth = room.rivals.reduce((sum, r) => sum + safeNonNeg(r.netWorth), 0);
      const tribute = Math.min(
        COUNCIL_CONSTANTS.marketTaxTributeCap,
        Math.round(totalRivalWealth * COUNCIL_CONSTANTS.marketTaxTributeRate)
      );
      humanGodfather.state = recordLedger(
        {
          ...humanGodfather.state,
          dirtyCash: safeNonNeg(humanGodfather.state.dirtyCash) + tribute,
        },
        {
          category: 'empire',
          kind: 'council_tribute',
          cityId: humanGodfather.state.cityId,
          cashDelta: tribute,
          titleAr: `إتاوة العرّاب اليومية (+$${formatUsd(tribute)})`,
          titleEn: `Daily Godfather Tribute (+$${formatUsd(tribute)})`,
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
  };

  const sweepDisconnectedPlayers = (): void => {
    const now = Date.now();
    for (const [code, room] of Object.entries(rooms)) {
      let changed = false;
      for (const [pid, slot] of Object.entries(room.players)) {
        if (
          !slot.connected &&
          slot.disconnectedAt !== null &&
          now - slot.disconnectedAt > ROOM_SYNC_CONSTANTS.disconnectGraceMs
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
  };

  return {
    persistRoom,
    removeRoom,
    broadcastRoom,
    armElectionDeadlineTimer,
    startSharedElection,
    checkAndFinalizeSharedElection,
    tryAdvanceRoomTurn,
    sweepDisconnectedPlayers,
  };
}
