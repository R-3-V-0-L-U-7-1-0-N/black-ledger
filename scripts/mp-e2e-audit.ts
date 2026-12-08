/**
 * Black Ledger — Real Express + Socket.IO Multiplayer E2E Security & Sync Auditor
 *
 * Spawns the real `server/index.ts` on an ephemeral localhost port with an isolated
 * temporary room store (never touching server/.rooms-store.json or Neon PostgreSQL)
 * and runs 16 live Socket.IO end-to-end security, governance, sync & election checks.
 *
 * Usage:
 *   npx tsx scripts/mp-e2e-audit.ts
 */

import { spawn, ChildProcess } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { io, Socket } from 'socket.io-client';

const PORT = 3199;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const TEMP_STORE = path.join(os.tmpdir(), `black-ledger-mp-e2e-${Date.now()}.json`);

interface AuthInfo {
  code: string;
  playerId: string;
  authToken: string;
}

interface RoomUpdatePayload {
  code: string;
  hostPlayerId: string;
  adminPlayerIds: string[];
  isLocked: boolean;
  hasPassword: boolean;
  day: number;
  myPlayerId: string;
  myReady: boolean;
  myState: {
    day: number;
    cityId: string;
    dirtyCash: number;
    inventory: Record<string, { qty: number; avgCost: number; purity?: number }>;
    prices: Record<string, { price: number; stock: number; demand: number }>;
    wholesaleListings?: Array<{ id: string; sellerId: string; commodityId: string; qty: number }>;
    council: { electionPending: boolean; nextElectionDay: number; godfatherId: string };
  };
  leaderboard: Array<{ socketId: string; name: string; role: string; ready: boolean; netWorth: number }>;
}

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForServerReady(timeoutMs = 15000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE_URL}/api/status`);
      if (res.ok) return;
    } catch {
      // Server still booting
    }
    await sleep(200);
  }
  throw new Error(`Multiplayer server did not respond on ${BASE_URL} within ${timeoutMs}ms`);
}

function connectClient(): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const s = io(BASE_URL, {
      transports: ['websocket'],
      reconnection: false,
      timeout: 5000,
    });
    const t = setTimeout(() => {
      s.disconnect();
      reject(new Error('Socket connect timeout'));
    }, 6000);
    s.once('connect', () => {
      clearTimeout(t);
      resolve(s);
    });
    s.once('connect_error', (err) => {
      clearTimeout(t);
      reject(err);
    });
  });
}

function waitForEvent<T>(
  socket: Socket,
  eventName: string,
  predicate?: (data: T) => boolean,
  timeoutMs = 5000
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(eventName, handler);
      reject(new Error(`Timed out waiting for socket event "${eventName}"`));
    }, timeoutMs);
    const handler = (data: T) => {
      if (!predicate || predicate(data)) {
        clearTimeout(timer);
        socket.off(eventName, handler);
        resolve(data);
      }
    };
    socket.on(eventName, handler);
  });
}

async function runSuite() {
  console.log('======================================================================');
  console.log('  BLACK LEDGER — MULTIPLAYER E2E SECURITY & SYNC AUDITOR');
  console.log(`  Target: ${BASE_URL} | Store: ${path.basename(TEMP_STORE)}`);
  console.log('======================================================================\n');

  const serverEntry = path.resolve(process.cwd(), 'server', 'index.ts');
  const child: ChildProcess = spawn(
    process.execPath,
    ['--import', 'tsx', serverEntry],
    {
      env: {
        ...process.env,
        PORT: String(PORT),
        NODE_ENV: 'development',
        DATABASE_URL: '',
        ALLOWED_ORIGINS: '',
        ROOM_STORE_PATH: TEMP_STORE,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );

  let stderrBuf = '';
  child.stderr?.on('data', (chunk) => {
    stderrBuf += String(chunk);
  });

  const sockets: Socket[] = [];
  const openSocket = async () => {
    const s = await connectClient();
    sockets.push(s);
    return s;
  };

  let passed = 0;
  const step = async (label: string, fn: () => Promise<void>) => {
    await fn();
    passed += 1;
    console.log(`  [PASS ${String(passed).padStart(2, '0')}] ${label}`);
  };

  try {
    await waitForServerReady();

    // 1. HTTP /api/status health check
    await step('HTTP /api/status reports ok=true & sandboxSupported=true', async () => {
      const res = await fetch(`${BASE_URL}/api/status`);
      assert(res.ok, 'Expected HTTP 200 on /api/status');
      const body = (await res.json()) as { ok: boolean; sandboxSupported: boolean; persistence: string };
      assert(body.ok === true, 'status.ok must be true');
      assert(body.sandboxSupported === true, 'status.sandboxSupported must be true');
      assert(body.persistence === 'file', `Expected isolated file persistence, got ${body.persistence}`);
    });

    const hostSock = await openSocket();
    const guestSock = await openSocket();
    const intruderSock = await openSocket();

    let hostAuth!: AuthInfo;
    let guestAuth!: AuthInfo;
    let hostUpdate!: RoomUpdatePayload;
    let guestUpdate!: RoomUpdatePayload;

    // 2. Password-protected room creation + wrong password rejection + valid join
    await step('Password-protected sandbox room create + wrong-password block + valid join', async () => {
      const authP = waitForEvent<AuthInfo>(hostSock, 'session_auth');
      const updP = waitForEvent<RoomUpdatePayload>(hostSock, 'room_update');
      hostSock.emit('create_room', {
        playerName: 'DonHost',
        durationMode: '90d',
        difficulty: 'medium',
        sandbox: true,
        sandboxPolicy: 'host_gm',
        password: 'secret-pass',
        playerId: 'pl-e2e-host',
      });
      hostAuth = await authP;
      hostUpdate = await updP;
      assert(hostAuth.code.startsWith('BL-'), `Invalid room code: ${hostAuth.code}`);
      assert(hostUpdate.hasPassword === true, 'Room should report hasPassword=true');

      // Intruder tries wrong password -> must be rejected
      const errP = waitForEvent<string>(intruderSock, 'room_error');
      intruderSock.emit('join_room', {
        code: hostAuth.code,
        playerName: 'Sneaky',
        password: 'wrong-password',
        playerId: 'pl-e2e-intruder',
      });
      const errMsg = await errP;
      assert(errMsg.toLowerCase().includes('password'), `Expected password error, got: ${errMsg}`);

      // Guest joins with valid password
      const gAuthP = waitForEvent<AuthInfo>(guestSock, 'session_auth');
      const gUpdP = waitForEvent<RoomUpdatePayload>(guestSock, 'room_update');
      guestSock.emit('join_room', {
        code: hostAuth.code,
        playerName: 'CapoGuest',
        password: 'secret-pass',
        playerId: 'pl-e2e-guest',
      });
      guestAuth = await gAuthP;
      guestUpdate = await gUpdP;
      assert(guestAuth.code === hostAuth.code, 'Guest joined wrong room');
      assert(guestUpdate.leaderboard.length === 2, 'Leaderboard should list 2 players');
    });

    // 3. IDOR / AuthToken Security Guard
    await step('IDOR impersonation with forged authToken is rejected cleanly', async () => {
      const errP = waitForEvent<string>(intruderSock, 'room_error');
      intruderSock.emit('player_action', {
        code: hostAuth.code,
        playerId: hostAuth.playerId,
        authToken: 'forged-token-00000000000000000000000000000000',
        actionSeq: 1,
      type: 'buy',
        payload: { id: 'weed', qty: 1 },
      });
      const errMsg = await errP;
      assert(errMsg.toLowerCase().includes('token'), `Expected invalid token error, got: ${errMsg}`);
    });

    // 4. Malicious payload validation (NaN/negative qty + blocked load_snapshot in MP sandbox)
    await step('Server ignores NaN/negative buys & blocks load_snapshot injection in MP sandbox', async () => {
      const cashBefore = hostUpdate.myState.dirtyCash;
      const upd1 = waitForEvent<RoomUpdatePayload>(hostSock, 'room_update');
      hostSock.emit('player_action', {
        code: hostAuth.code,
        playerId: hostAuth.playerId,
        authToken: hostAuth.authToken,
        actionSeq: 1,
      type: 'buy',
        payload: { id: 'weed', qty: -50 },
      });
      hostUpdate = await upd1;
      assert(hostUpdate.myState.dirtyCash === cashBefore, 'Negative buy modified cash!');

      const upd2 = waitForEvent<RoomUpdatePayload>(hostSock, 'room_update');
      hostSock.emit('player_action', {
        code: hostAuth.code,
        playerId: hostAuth.playerId,
        authToken: hostAuth.authToken,
        actionSeq: 2,
      type: 'sandbox_action',
        payload: { action: { kind: 'load_snapshot', snapshot: { day: 999, dirtyCash: 999999999 } } },
      });
      hostUpdate = await upd2;
      assert(hostUpdate.day === 1, 'load_snapshot must NEVER execute on multiplayer server!');

      // P3-01 Red-Team: Attempt NaN market poisoning via malformed sandbox set_market_item
      const upd3 = waitForEvent<RoomUpdatePayload>(hostSock, 'room_update');
      hostSock.emit('player_action', {
        code: hostAuth.code,
        playerId: hostAuth.playerId,
        authToken: hostAuth.authToken,
        actionSeq: 3,
      type: 'sandbox_action',
        payload: { action: { kind: 'set_market_item', commodityId: 'weed', saturation: 'NaN_EXPLOIT' } },
      });
      hostUpdate = await upd3;
      const weedSat = (hostUpdate.myState as unknown as { saturation?: Record<string, Record<string, number>> })
        .saturation?.[hostUpdate.myState.cityId]?.weed ?? 0;
      assert(Number.isFinite(weedSat), 'Malformed sandbox set_market_item poisoned saturation with NaN!');
    });

    // 5. Shared market trade + P2P Wholesale settlement across players
    await step('P2P Wholesale listing & cross-player purchase settles cash directly to seller', async () => {
      const targetItem = Object.keys(hostUpdate.myState.prices).find(
        (id) => (hostUpdate.myState.prices[id]?.stock ?? 0) >= 5 && hostUpdate.myState.prices[id].price <= 150
      );
      assert(targetItem, 'Expected an affordable in-stock commodity on Day 1');

      const afterBuy = waitForEvent<RoomUpdatePayload>(
        hostSock,
        'room_update',
        (d) => (d.myState.inventory[targetItem]?.qty ?? 0) === 4
      );
      hostSock.emit('player_action', {
        code: hostAuth.code,
        playerId: hostAuth.playerId,
        authToken: hostAuth.authToken,
        actionSeq: 4,
      type: 'buy',
        payload: { id: targetItem, qty: 4 },
      });
      hostUpdate = await afterBuy;
      assert((hostUpdate.myState.inventory[targetItem]?.qty ?? 0) === 4, 'Host buy failed');

      const hasHostLot = (d: RoomUpdatePayload) =>
        (d.myState.wholesaleListings || []).some(
          (l) => l.sellerId === hostAuth.playerId && l.commodityId === targetItem
        );
      const hostAfterPost = waitForEvent<RoomUpdatePayload>(hostSock, 'room_update', hasHostLot);
      const guestSeesLot = waitForEvent<RoomUpdatePayload>(guestSock, 'room_update', hasHostLot);
      hostSock.emit('player_action', {
        code: hostAuth.code,
        playerId: hostAuth.playerId,
        authToken: hostAuth.authToken,
        actionSeq: 5,
      type: 'wholesale_post',
        payload: { id: targetItem, qty: 4, tier: 'market', fromStash: false },
      });
      hostUpdate = await hostAfterPost;
      guestUpdate = await guestSeesLot;

      const myLot = (guestUpdate.myState.wholesaleListings || []).find(
        (l) => l.sellerId === hostAuth.playerId && l.commodityId === targetItem
      );
      assert(myLot, 'Guest did not receive Host P2P wholesale listing');

      const hostCashBeforeSale = hostUpdate.myState.dirtyCash;
      const hostPaidP = waitForEvent<RoomUpdatePayload>(
        hostSock,
        'room_update',
        (d) => d.myState.dirtyCash > hostCashBeforeSale
      );
      guestSock.emit('player_action', {
        code: guestAuth.code,
        playerId: guestAuth.playerId,
        authToken: guestAuth.authToken,
        actionSeq: 1,
      type: 'wholesale_buy',
        payload: { listingId: myLot.id, qty: 4 },
      });
      hostUpdate = await hostPaidP;
      assert(hostUpdate.myState.dirtyCash > hostCashBeforeSale, 'Seller was not credited for P2P sale');
    });

    // 6. Simultaneous WeGo Turn Advance & Day Lock Parity
    await step('Simultaneous WeGo turn advance moves both players from Day 1 -> Day 2 in sync', async () => {
      const hReady = waitForEvent<RoomUpdatePayload>(hostSock, 'room_update', (d) => d.myReady === true);
      hostSock.emit('player_action', {
        code: hostAuth.code,
        playerId: hostAuth.playerId,
        authToken: hostAuth.authToken,
        actionSeq: 6,
      type: 'toggle_ready',
      });
      await hReady;

      const hDay2 = waitForEvent<RoomUpdatePayload>(hostSock, 'room_update', (d) => d.day === 2);
      const gDay2 = waitForEvent<RoomUpdatePayload>(guestSock, 'room_update', (d) => d.day === 2);
      guestSock.emit('player_action', {
        code: guestAuth.code,
        playerId: guestAuth.playerId,
        authToken: guestAuth.authToken,
        actionSeq: 2,
      type: 'toggle_ready',
      });
      hostUpdate = await hDay2;
      guestUpdate = await gDay2;
      assert(hostUpdate.myState.day === 2 && guestUpdate.myState.day === 2, 'Day desync between players!');
    });

    // 7. Room Governance: Promote Admin + Admin Lock blocks 3rd player + Admin CANNOT kick Host
    await step('Governance: Promote Admin -> Admin locks room -> Admin blocked from kicking Host', async () => {
      const gPromoted = waitForEvent<RoomUpdatePayload>(
        guestSock,
        'room_update',
        (d) => d.adminPlayerIds.includes(guestAuth.playerId)
      );
      hostSock.emit('player_action', {
        code: hostAuth.code,
        playerId: hostAuth.playerId,
        authToken: hostAuth.authToken,
        actionSeq: 7,
      type: 'promote_admin',
        payload: { targetPlayerId: guestAuth.playerId },
      });
      guestUpdate = await gPromoted;

      const lockedP = waitForEvent<RoomUpdatePayload>(hostSock, 'room_update', (d) => d.isLocked === true);
      guestSock.emit('player_action', {
        code: guestAuth.code,
        playerId: guestAuth.playerId,
        authToken: guestAuth.authToken,
        actionSeq: 3,
      type: 'toggle_room_lock',
      });
      await lockedP;

      // Intruder with valid password must be blocked while room is locked
      const lockErr = waitForEvent<string>(intruderSock, 'room_error');
      intruderSock.emit('join_room', {
        code: hostAuth.code,
        playerName: 'LateJoiner',
        password: 'secret-pass',
        playerId: 'pl-e2e-intruder',
      });
      assert((await lockErr).toLowerCase().includes('locked'), 'Expected locked room error');

      // Admin tries to kick Host -> MUST fail!
      const kickHostErr = waitForEvent<string>(guestSock, 'room_error');
      guestSock.emit('player_action', {
        code: guestAuth.code,
        playerId: guestAuth.playerId,
        authToken: guestAuth.authToken,
        actionSeq: 4,
      type: 'kick_player',
        payload: { targetPlayerId: hostAuth.playerId },
      });
      assert((await kickHostErr).toLowerCase().includes('not authorized'), 'Admin was allowed to kick Host!');

      // Unlock room so Intruder can join for kick test
      const unlockedP = waitForEvent<RoomUpdatePayload>(hostSock, 'room_update', (d) => d.isLocked === false);
      guestSock.emit('player_action', {
        code: guestAuth.code,
        playerId: guestAuth.playerId,
        authToken: guestAuth.authToken,
        actionSeq: 5,
      type: 'toggle_room_lock',
      });
      await unlockedP;
    });

    // 8. Kick Player + Permanent Kick Ban Enforcement
    await step('Admin kicks 3rd player & kicked player is blocked from rejoining', async () => {
      const iAuthP = waitForEvent<AuthInfo>(intruderSock, 'session_auth');
      const iJoinUpd = waitForEvent<RoomUpdatePayload>(intruderSock, 'room_update');
      intruderSock.emit('join_room', {
        code: hostAuth.code,
        playerName: 'Troublemaker',
        password: 'secret-pass',
        playerId: 'pl-e2e-intruder',
      });
      const intruderAuth = await iAuthP;
      await iJoinUpd;

      const kickedEvent = waitForEvent<string>(intruderSock, 'room_kicked');
      const hostSees2 = waitForEvent<RoomUpdatePayload>(
        hostSock,
        'room_update',
        (d) => d.leaderboard.length === 2
      );
      guestSock.emit('player_action', {
        code: guestAuth.code,
        playerId: guestAuth.playerId,
        authToken: guestAuth.authToken,
        actionSeq: 6,
      type: 'kick_player',
        payload: { targetPlayerId: intruderAuth.playerId },
      });
      await kickedEvent;
      await hostSees2;

      const bannedErr = waitForEvent<string>(intruderSock, 'room_error');
      intruderSock.emit('join_room', {
        code: hostAuth.code,
        playerName: 'Troublemaker',
        password: 'secret-pass',
        playerId: intruderAuth.playerId,
      });
      assert((await bannedErr).toLowerCase().includes('kicked'), 'Kicked player was allowed to rejoin!');

      // P3-02 Red-Team: Kicked intruder tries to bypass ban by generating a brand-new playerId from the same IP!
      const bannedNewIdErr = waitForEvent<string>(intruderSock, 'room_error');
      intruderSock.emit('join_room', {
        code: hostAuth.code,
        playerName: 'BanEvader',
        password: 'secret-pass',
        playerId: 'pl-brand-new-evader-id',
      });
      assert((await bannedNewIdErr).toLowerCase().includes('kicked'), 'Kicked player bypassed ban by swapping playerId!');
    });

    // 9. Shared Godfather Election + Forged candidateId Guard
    await step('Shared Election rejects forged candidateId & resolves cleanly on valid ballots', async () => {
      const electOpen = waitForEvent<RoomUpdatePayload>(
        hostSock,
        'room_update',
        (d) => d.myState.council.electionPending === true
      );
      hostSock.emit('player_action', {
        code: hostAuth.code,
        playerId: hostAuth.playerId,
        authToken: hostAuth.authToken,
        actionSeq: 8,
      type: 'sandbox_action',
        payload: { action: { kind: 'trigger_election_now' } },
      });
      hostUpdate = await electOpen;

      // Host sends forged candidateId -> must NOT count as voted!
      const forgedResp = waitForEvent<RoomUpdatePayload>(hostSock, 'room_update');
      hostSock.emit('player_action', {
        code: hostAuth.code,
        playerId: hostAuth.playerId,
        authToken: hostAuth.authToken,
        actionSeq: 9,
      type: 'council_vote',
        payload: { candidateId: 'nonexistent_fake_god' },
      });
      const afterForged = await forgedResp;
      assert(afterForged.myState.council.electionPending === true, 'Election closed on forged vote');

      // Both players cast real votes -> election resolves cleanly
      const hResolved = waitForEvent<RoomUpdatePayload>(
        hostSock,
        'room_update',
        (d) => d.myState.council.electionPending === false
      );
      hostSock.emit('player_action', {
        code: hostAuth.code,
        playerId: hostAuth.playerId,
        authToken: hostAuth.authToken,
        actionSeq: 10,
      type: 'council_vote',
        payload: { candidateId: hostAuth.playerId },
      });
      guestSock.emit('player_action', {
        code: guestAuth.code,
        playerId: guestAuth.playerId,
        authToken: guestAuth.authToken,
        actionSeq: 7,
      type: 'council_vote',
        payload: { candidateId: hostAuth.playerId },
      });
      hostUpdate = await hResolved;
      assert(hostUpdate.myState.council.nextElectionDay > hostUpdate.day, 'Next election day did not advance');
    });

    // 10. Host Transfer (Previous Host becomes Admin)
    await step('Host Transfer promotes Guest to Host and preserves previous Host as Admin', async () => {
      const transferred = waitForEvent<RoomUpdatePayload>(
        hostSock,
        'room_update',
        (d) => d.hostPlayerId === guestAuth.playerId
      );
      hostSock.emit('player_action', {
        code: hostAuth.code,
        playerId: hostAuth.playerId,
        authToken: hostAuth.authToken,
        actionSeq: 11,
      type: 'transfer_host',
        payload: { targetPlayerId: guestAuth.playerId },
      });
      hostUpdate = await transferred;
      assert(
        hostUpdate.adminPlayerIds.includes(hostAuth.playerId),
        'Previous Host was not preserved as Admin'
      );
    });

    // 11. S3-03 State Leak Guard: Verify rival human wholesale origAvgCost is redacted from room_update!
    await step('S3-03 State Leak: Rival wholesale origAvgCost is stripped from room_update', async () => {
      const hostInv = hostUpdate.myState.inventory || {};
      const sellCid = Object.keys(hostInv).find((k) => (hostInv[k]?.qty ?? 0) > 0);
      if (!sellCid) {
        // Buy a quick unit on Host first
        const buyId = Object.keys(hostUpdate.myState.prices || {}).find(
          (k) => (hostUpdate.myState.prices[k]?.stock ?? 0) >= 2 && hostUpdate.myState.prices[k].price <= 500
        ) || 'weed';
        const boughtP = waitForEvent<RoomUpdatePayload>(
          hostSock,
          'room_update',
          (d) => (d.myState.inventory?.[buyId]?.qty ?? 0) > 0
        );
        hostSock.emit('player_action', {
          code: hostAuth.code,
          playerId: hostAuth.playerId,
          authToken: hostAuth.authToken,
          actionSeq: 12,
      type: 'buy',
          payload: { id: buyId, qty: 2 },
        });
        hostUpdate = await boughtP;
      }
      const lotCid = Object.keys(hostUpdate.myState.inventory || {}).find(
        (k) => (hostUpdate.myState.inventory[k]?.qty ?? 0) > 0
      )!;
      const guestSeesLot = waitForEvent<RoomUpdatePayload>(
        guestSock,
        'room_update',
        (d) =>
          (d.myState.wholesaleListings || []).some(
            (l) => l.sellerId === hostAuth.playerId && l.commodityId === lotCid
          )
      );
      hostSock.emit('player_action', {
        code: hostAuth.code,
        playerId: hostAuth.playerId,
        authToken: hostAuth.authToken,
        actionSeq: 13,
      type: 'wholesale_post',
        payload: { id: lotCid, qty: 1, tier: 'market', fromStash: false },
      });
      guestUpdate = await guestSeesLot;
      const rivalLot = (guestUpdate.myState.wholesaleListings || []).find(
        (l) => l.sellerId === hostAuth.playerId && l.commodityId === lotCid
      ) as Record<string, unknown> | undefined;
      assert(rivalLot, 'Guest should see Host wholesale lot');
      assert(
        rivalLot.origAvgCost === undefined,
        `Expected origAvgCost to be redacted for rival, got ${String(rivalLot.origAvgCost)}`
      );
    });

    // 12. S3-04 ActionSeq Replay Protection + S3-02 Shared City Stock Deduction!
    await step('S3-04 Replay Guard + S3-02 Shared City Stock sync across co-located players', async () => {
      const commonItem = Object.keys(hostUpdate.myState.prices || {}).find(
        (k) =>
          (hostUpdate.myState.prices[k]?.stock ?? 0) >= 4 &&
          (guestUpdate.myState.prices?.[k]?.stock ?? 0) >= 4 &&
          hostUpdate.myState.prices[k].price <= 300
      ) || 'weed';
      const guestStockBefore = guestUpdate.myState.prices[commonItem]?.stock ?? 0;

      // Host buys 2 units with actionSeq=10 -> Guest in same city must see stock drop by 2!
      const guestStockDropped = waitForEvent<RoomUpdatePayload>(
        guestSock,
        'room_update',
        (d) => (d.myState.prices?.[commonItem]?.stock ?? 9999) <= guestStockBefore - 2
      );
      const hostAfterSeq10 = waitForEvent<RoomUpdatePayload>(
        hostSock,
        'room_update',
        (d) => (d.myState.prices?.[commonItem]?.stock ?? 9999) < (hostUpdate.myState.prices?.[commonItem]?.stock ?? 9999)
      );
      hostSock.emit('player_action', {
        code: hostAuth.code,
        playerId: hostAuth.playerId,
        authToken: hostAuth.authToken,
        actionSeq: 14,
      type: 'buy',
        payload: { id: commonItem, qty: 2 },
      });
      hostUpdate = await hostAfterSeq10;
      guestUpdate = await guestStockDropped;
      const cashAfterSeq10 = hostUpdate.myState.dirtyCash;

      // Replaying stale actionSeq=10 MUST be silently dropped (cash unchanged!)
      hostSock.emit('player_action', {
        code: hostAuth.code,
        playerId: hostAuth.playerId,
        authToken: hostAuth.authToken,
        actionSeq: 14,
      type: 'buy',
        payload: { id: commonItem, qty: 2 },
      });
      await sleep(250);
      // Verify via a new seq=11 harmless toggle_ready that cash did not drop from replayed seq=10
      const verifyP = waitForEvent<RoomUpdatePayload>(
        hostSock,
        'room_update',
        (d) => d.myReady !== hostUpdate.myReady
      );
      hostSock.emit('player_action', {
        code: hostAuth.code,
        playerId: hostAuth.playerId,
        authToken: hostAuth.authToken,
        actionSeq: 15,
      type: 'toggle_ready',
      });
      hostUpdate = await verifyP;
      assert(
        hostUpdate.myState.dirtyCash === cashAfterSeq10,
        `Replayed actionSeq=10 executed! Cash went ${cashAfterSeq10} -> ${hostUpdate.myState.dirtyCash}`
      );
    });

    // 13. S3-06 Duplicate Nickname Reject + S3-01 Concurrent Lock/Join TOCTOU Safety (isolated clean room)!
    await step('S3-06 Duplicate Nickname rejected + S3-01 Concurrent Lock/Join TOCTOU blocked', async () => {
      const h2Sock = await openSocket();
      const h2AuthP = waitForEvent<AuthInfo>(h2Sock, 'session_auth');
      const h2UpdP = waitForEvent<RoomUpdatePayload>(h2Sock, 'room_update');
      h2Sock.emit('create_room', {
        playerName: 'UniqueBoss',
        durationMode: '90d',
        difficulty: 'medium',
        sandbox: false,
        sandboxPolicy: 'host_gm',
        password: 'secret-pass',
        playerId: 'pl-toctou-host',
      });
      const h2Auth = await h2AuthP;
      await h2UpdP;

      // 13a. Case-insensitive duplicate nickname must be rejected cleanly
      const dupSock = await openSocket();
      const dupErr = waitForEvent<string>(dupSock, 'room_error');
      dupSock.emit('join_room', {
        code: h2Auth.code,
        playerName: 'uniqueboss',
        password: 'secret-pass',
        playerId: 'pl-dup-name-test',
      });
      const errMsg = await dupErr;
      assert(
        errMsg.includes('already taken') || errMsg.includes('مستخدم'),
        `Expected duplicate nickname error, got: ${errMsg}`
      );

      // 13b. Concurrent join_room + immediate toggle_room_lock during async scrypt must NOT bypass lock!
      const raceSock = await openSocket();
      const raceErrP = waitForEvent<string>(raceSock, 'room_error');
      const lockDoneP = waitForEvent<RoomUpdatePayload>(
        h2Sock,
        'room_update',
        (d) => d.isLocked === true
      );
      raceSock.emit('join_room', {
        code: h2Auth.code,
        playerName: 'RaceJoiner',
        password: 'secret-pass',
        playerId: 'pl-race-joiner',
      });
      h2Sock.emit('player_action', {
        code: h2Auth.code,
        playerId: h2Auth.playerId,
        authToken: h2Auth.authToken,
        actionSeq: 1,
      type: 'toggle_room_lock',
      });
      await lockDoneP;
      const raceErr = await raceErrP;
      assert(
        raceErr.includes('locked') || raceErr.includes('مغلقة'),
        `Expected TOCTOU lock rejection, got: ${raceErr}`
      );

      // Clean up temporary room so activeRooms check in final step stays exact!
      h2Sock.emit('leave_room', {
        code: h2Auth.code,
        playerId: h2Auth.playerId,
        authToken: h2Auth.authToken,
      });
      dupSock.disconnect();
      raceSock.disconnect();
      await sleep(200);
      h2Sock.disconnect();
    });

    // 14. S3-06 Surrender clears Ghost Godfather seat cleanly!
    await step('S3-06 Ghost Godfather cleared when seated Godfather surrenders', async () => {
      // Make Host the Godfather via Sandbox, then have Host surrender and verify Guest sees Godfather cleared!
      const hostBecameGf = waitForEvent<RoomUpdatePayload>(
        hostSock,
        'room_update',
        (d) => d.myState.council?.godfatherId === hostAuth.playerId
      );
      hostSock.emit('player_action', {
        code: hostAuth.code,
        playerId: hostAuth.playerId,
        authToken: hostAuth.authToken,
        actionSeq: 16,
      type: 'sandbox_action',
        payload: { action: { kind: 'become_godfather' } },
      });
      await hostBecameGf;

      const guestSeesCleared = waitForEvent<RoomUpdatePayload>(
        guestSock,
        'room_update',
        (d) => d.myState.council?.godfatherId !== hostAuth.playerId
      );
      hostSock.emit('player_action', {
        code: hostAuth.code,
        playerId: hostAuth.playerId,
        authToken: hostAuth.authToken,
        actionSeq: 17,
      type: 'surrender',
      });
      guestUpdate = await guestSeesCleared;
      assert(
        guestUpdate.myState.council?.godfatherId !== hostAuth.playerId,
        'Surrendered player remained Ghost Godfather!'
      );
    });

    // 15. Room Chat Broadcast
    await step('Room Chat broadcasts cleanly with sender rank & text', async () => {
      const chatUpd = waitForEvent<RoomUpdatePayload & { chatMessages: Array<{ text: string }> }>(
        guestSock,
        'room_update',
        (d) => (d.chatMessages || []).some((m) => m.text === 'Syndicate audit check')
      );
      hostSock.emit('send_chat', {
        code: hostAuth.code,
        playerId: hostAuth.playerId,
        authToken: hostAuth.authToken,
        text: 'Syndicate audit check',
      });
      await chatUpd;
    });

    // 16. Clean Leave & Room Disposal
    await step('Both players leave cleanly and empty room is disposed (activeRooms=0)', async () => {
      const oneLeft = waitForEvent<RoomUpdatePayload>(
        guestSock,
        'room_update',
        (d) => d.leaderboard.length === 1
      );
      hostSock.emit('leave_room', {
        code: hostAuth.code,
        playerId: hostAuth.playerId,
        authToken: hostAuth.authToken,
      });
      await oneLeft;

      guestSock.emit('leave_room', {
        code: guestAuth.code,
        playerId: guestAuth.playerId,
        authToken: guestAuth.authToken,
      });
      await sleep(250);

      const statusRes = await fetch(`${BASE_URL}/api/status`);
      const statusJson = (await statusRes.json()) as { activeRooms: number };
      assert(statusJson.activeRooms === 0, `Expected 0 activeRooms, got ${statusJson.activeRooms}`);
    });

    console.log(`\n  [CLEAN] ALL ${passed}/16 Multiplayer E2E Security & Sync tests PASSED!`);
  } finally {
    for (const s of sockets) {
      try {
        s.disconnect();
      } catch {
        // ignore
      }
    }
    try {
      child.kill();
    } catch {
      // ignore
    }
    await sleep(150);
    for (const p of [TEMP_STORE, `${TEMP_STORE}.tmp`]) {
      try {
        if (fs.existsSync(p)) fs.unlinkSync(p);
      } catch {
        // ignore
      }
    }
    if (stderrBuf.trim()) {
      console.warn('\n[Server stderr]\n' + stderrBuf.trim());
    }
  }
}

runSuite().catch((err) => {
  console.error('\n[MP E2E AUDIT FAILED]', err);
  process.exit(1);
});
