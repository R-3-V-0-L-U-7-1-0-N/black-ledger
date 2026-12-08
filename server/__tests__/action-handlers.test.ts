import { describe, expect, it } from 'vitest';
import { createInitialCouncil } from '../../src/engine/council';
import { createInitialState } from '../../src/engine/turnProcessor';
import { ActionContext, dispatchPlayerAction } from '../actionHandlers';
import { RoomSyncController } from '../roomSync';
import { createRateLimiter, hashAuthToken } from '../security';
import { PlayerSlot, Room } from '../types';

function makeSlot(playerId: string, name: string, seedOffset: number = 0): PlayerSlot {
  const initial = createInitialState('90d', 202650 + seedOffset, 'medium');
  return {
    playerId,
    authTokenHash: hashAuthToken(`tok-${playerId}`),
    authTokenExpiresAt: Date.now() + 60_000,
    lastActionSeq: 0,
    socketId: `sock-${playerId}`,
    connected: true,
    disconnectedAt: null,
    name,
    ready: false,
    autoVoteMode: 'manual',
    pendingTravel: null,
    bribedRivals: [],
    state: initial,
  };
}

function makeRoomHarness(sandbox: boolean = true) {
  const p1 = makeSlot('p1', 'Host Don', 0);
  const p2 = makeSlot('p2', 'Guest Don', 17);
  p1.state.dirtyCash = 100_000;
  p2.state.dirtyCash = 100_000;

  const room: Room = {
    code: 'BL-ACT1',
    hostPlayerId: 'p1',
    adminPlayerIds: [],
    isLocked: false,
    passwordSalt: null,
    passwordHash: null,
    kickedPlayerIds: [],
    durationMode: '90d',
    difficulty: 'medium',
    sandbox,
    sandboxPolicy: 'open',
    seed: 202650,
    prngState: p1.state.prngState,
    day: 1,
    sharedSaturation: p1.state.saturation,
    sharedThirst: p1.state.thirst || {},
    sharedMarketControl: p1.state.marketControl,
    sharedWholesaleListings: p1.state.wholesaleListings || [],
    sharedMapEvents: p1.state.mapEvents || [],
    rivals: p1.state.rivals,
    council: createInitialCouncil(),
    electionVotes: {},
    electionTimer: null,
    chatMessages: [],
    players: { p1, p2 },
  };
  const rooms: Record<string, Room> = { [room.code]: room };

  const stats = { persisted: 0, broadcasts: 0, errors: [] as string[], kicked: [] as string[] };
  const sync: RoomSyncController = {
    persistRoom: () => {
      stats.persisted += 1;
    },
    removeRoom: (c) => {
      delete rooms[c];
    },
    broadcastRoom: () => {
      stats.broadcasts += 1;
    },
    armElectionDeadlineTimer: () => {},
    startSharedElection: () => {
      room.council.electionPending = true;
    },
    checkAndFinalizeSharedElection: () => false,
    tryAdvanceRoomTurn: () => false,
    sweepDisconnectedPlayers: () => {},
  };

  const makeCtx = (slot: PlayerSlot): ActionContext => ({
    room,
    rooms,
    slot,
    clientIp: '127.0.0.1',
    rateLimiter: createRateLimiter(),
    sync,
    emitError: (msg) => stats.errors.push(msg),
    notifyKickedSocket: (sid) => stats.kicked.push(sid),
  });

  return { room, rooms, p1, p2, stats, makeCtx };
}

describe('Phase 2C — Authoritative Server Action Handlers Seal (L3/L4)', () => {
  it('1. enforces mandatory monotonic actionSeq replay guard (BUG-001) & blocks non-governance actions while in transit/custody', async () => {
    const { p1, makeCtx } = makeRoomHarness();

    // Missing actionSeq (BUG-001) MUST be strictly dropped!
    expect(
      await dispatchPlayerAction(makeCtx(p1), {
        type: 'buy',
        payload: { id: 'weed', qty: 5 },
        hasActionSeq: false,
        actionSeq: null,
      })
    ).toBe(false);

    // Invalid seq (0 / null) when hasActionSeq=true MUST be dropped!
    expect(
      await dispatchPlayerAction(makeCtx(p1), {
        type: 'buy',
        payload: { id: 'weed', qty: 5 },
        hasActionSeq: true,
        actionSeq: null,
      })
    ).toBe(false);

    // Valid seq=1 executes
    expect(
      await dispatchPlayerAction(makeCtx(p1), {
        type: 'buy',
        payload: { id: 'weed', qty: 5 },
        hasActionSeq: true,
        actionSeq: 1,
      })
    ).toBe(true);
    expect(p1.lastActionSeq).toBe(1);
    expect(p1.state.inventory.weed?.qty).toBe(5);

    // Replayed seq=1 MUST be dropped!
    expect(
      await dispatchPlayerAction(makeCtx(p1), {
        type: 'buy',
        payload: { id: 'weed', qty: 5 },
        hasActionSeq: true,
        actionSeq: 1,
      })
    ).toBe(false);
    expect(p1.state.inventory.weed?.qty).toBe(5);

    // Unknown action type (BUG-012) MUST return false without persisting/broadcasting!
    expect(
      await dispatchPlayerAction(makeCtx(p1), {
        type: 'completely_unknown_action',
        payload: {},
        hasActionSeq: true,
        actionSeq: 2,
      })
    ).toBe(false);

    // Custody lock blocks trading but allows room governance (toggle_room_lock)
    p1.inCustodyDaysLeft = 2;
    expect(
      await dispatchPlayerAction(makeCtx(p1), {
        type: 'buy',
        payload: { id: 'weed', qty: 5 },
        hasActionSeq: true,
        actionSeq: 3,
      })
    ).toBe(false);

    expect(
      await dispatchPlayerAction(makeCtx(p1), {
        type: 'toggle_room_lock',
        payload: {},
        hasActionSeq: true,
        actionSeq: 4,
      })
    ).toBe(true);
    expect(makeCtx(p1).room.isLocked).toBe(true);
  });

  it('2. strictly validates enum/union payloads, blocks S0.1 sandbox exploits, clears ready on trade (BUG-008) & syncs shared city stock', async () => {
    const { room, p1, p2, makeCtx } = makeRoomHarness(true);
    const p2StartWeedStock = p2.state.prices.weed.stock ?? 0;

    // Forged gang / asset / decree actions are strict no-ops (never crash or mutate!)
    const cashBefore = p1.state.dirtyCash;
    await dispatchPlayerAction(makeCtx(p1), {
      type: 'gang',
      payload: { action: 'buy_weapon:laser_cannon' },
      hasActionSeq: true,
      actionSeq: 1,
    });
    await dispatchPlayerAction(makeCtx(p1), {
      type: 'asset_build',
      payload: { typeId: 'nuclear_plant', cityId: 'bronx' },
      hasActionSeq: true,
      actionSeq: 2,
    });
    await dispatchPlayerAction(makeCtx(p1), {
      type: 'sandbox_action',
      payload: { action: { kind: 'load_snapshot', snapshot: {} } },
      hasActionSeq: true,
      actionSeq: 3,
    });
    expect(p1.state.dirtyCash).toBe(cashBefore);

    // BUG-008: Ready player performing market buy must have ready cleared to false
    p1.ready = true;
    await dispatchPlayerAction(makeCtx(p1), {
      type: 'buy',
      payload: { id: 'weed', qty: 6 },
      hasActionSeq: true,
      actionSeq: 4,
    });
    expect(p1.ready).toBe(false);
    expect((p2.state.prices.weed.stock ?? 0)).toBe(Math.max(0, p2StartWeedStock - 6));

    // P2P Wholesale post + cross-player buy credits seller directly
    await dispatchPlayerAction(makeCtx(p1), {
      type: 'wholesale_post',
      payload: { id: 'weed', qty: 4, tier: 'market', fromStash: false },
      hasActionSeq: true,
      actionSeq: 5,
    });
    const postedLot = room.sharedWholesaleListings.find((l) => l.sellerId === 'p1');
    expect(postedLot).toBeDefined();
    const p1CashBeforeSale = p1.state.dirtyCash;
    await dispatchPlayerAction(makeCtx(p2), {
      type: 'wholesale_buy',
      payload: { listingId: postedLot!.id, qty: 4 },
      hasActionSeq: true,
      actionSeq: 1,
    });
    expect(p1.state.dirtyCash).toBeGreaterThan(p1CashBeforeSale);
    expect(p2.state.inventory.weed?.qty).toBe(4);
  });

  it('3. handles governance authorization, kick cleanup & surrender Ghost Godfather transfer cleanly', async () => {
    const { room, p1, p2, stats, makeCtx } = makeRoomHarness(false);
    room.council.godfatherId = 'p1';

    // Non-host p2 cannot kick host p1
    await dispatchPlayerAction(makeCtx(p2), {
      type: 'kick_player',
      payload: { targetPlayerId: 'p1' },
      hasActionSeq: true,
      actionSeq: 1,
    });
    expect(room.players.p1).toBeDefined();
    expect(stats.errors.length).toBe(1);

    // Host p1 promotes p2 to Admin
    await dispatchPlayerAction(makeCtx(p1), {
      type: 'promote_admin',
      payload: { targetPlayerId: 'p2' },
      hasActionSeq: true,
      actionSeq: 1,
    });
    expect(room.adminPlayerIds).toContain('p2');

    // Seated Godfather p1 surrenders -> Ghost Godfather seat is transferred away from p1
    await dispatchPlayerAction(makeCtx(p1), {
      type: 'surrender',
      payload: {},
      hasActionSeq: true,
      actionSeq: 2,
    });
    expect(p1.state.gameOver).toBe(true);
    expect(room.council.godfatherId).not.toBe('p1');

    // Host p1 kicks p2 -> socket notified & p2 removed
    await dispatchPlayerAction(makeCtx(p1), {
      type: 'kick_player',
      payload: { targetPlayerId: 'p2' },
      hasActionSeq: true,
      actionSeq: 3,
    });
    expect(room.players.p2).toBeUndefined();
    expect(stats.kicked).toContain('sock-p2');
  });
});
