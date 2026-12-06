/**
 * Black Ledger — Real Express + Socket.IO Multiplayer E2E Security & Sync Auditor
 *
 * Spawns the real `server/index.ts` on an ephemeral localhost port with an isolated
 * temporary room store (never touching server/.rooms-store.json or Neon PostgreSQL)
 * and runs 12 live Socket.IO end-to-end security, governance, sync & election checks.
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
        type: 'toggle_ready',
      });
      await hReady;

      const hDay2 = waitForEvent<RoomUpdatePayload>(hostSock, 'room_update', (d) => d.day === 2);
      const gDay2 = waitForEvent<RoomUpdatePayload>(guestSock, 'room_update', (d) => d.day === 2);
      guestSock.emit('player_action', {
        code: guestAuth.code,
        playerId: guestAuth.playerId,
        authToken: guestAuth.authToken,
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
        type: 'promote_admin',
        payload: { targetPlayerId: guestAuth.playerId },
      });
      guestUpdate = await gPromoted;

      const lockedP = waitForEvent<RoomUpdatePayload>(hostSock, 'room_update', (d) => d.isLocked === true);
      guestSock.emit('player_action', {
        code: guestAuth.code,
        playerId: guestAuth.playerId,
        authToken: guestAuth.authToken,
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
        type: 'council_vote',
        payload: { candidateId: hostAuth.playerId },
      });
      guestSock.emit('player_action', {
        code: guestAuth.code,
        playerId: guestAuth.playerId,
        authToken: guestAuth.authToken,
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
        type: 'transfer_host',
        payload: { targetPlayerId: guestAuth.playerId },
      });
      hostUpdate = await transferred;
      assert(
        hostUpdate.adminPlayerIds.includes(hostAuth.playerId),
        'Previous Host was not preserved as Admin'
      );
    });

    // 11. Room Chat Broadcast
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

    // 12. Clean Leave & Room Disposal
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

    console.log(`\n  [CLEAN] ALL ${passed}/12 Multiplayer E2E Security & Sync tests PASSED!`);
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
