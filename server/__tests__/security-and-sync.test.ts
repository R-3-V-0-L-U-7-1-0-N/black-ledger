import { describe, expect, it } from 'vitest';
import { createInitialCouncil } from '../../src/engine/council';
import { createInitialState } from '../../src/engine/turnProcessor';
import {
  buildPlayerRoomUpdatePayload,
  clearGhostGodfather,
  getRoomGov,
  purgePlayerListings,
} from '../roomSync';
import {
  createRateLimiter,
  generateAuthToken,
  getClientIp,
  hashAuthToken,
  hashRoomPasswordAsync,
  isOriginAllowed,
  verifyRoomPasswordAsync,
  verifySlotToken,
} from '../security';
import { PlayerSlot, Room } from '../types';

function makeSlot(playerId: string, name: string, token: string): PlayerSlot {
  const initial = createInitialState('90d', 202601, 'medium');
  return {
    playerId,
    authTokenHash: hashAuthToken(token),
    authTokenExpiresAt: Date.now() + 60_000,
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

describe('Phase 2B — Server Security & Room Sync Redaction Seal (L3/L4)', () => {
  it('1. isOriginAllowed fails closed in production when unset & enforces exact origin allowlist', () => {
    expect(isOriginAllowed(undefined, [], 'production')).toBe(true);
    expect(isOriginAllowed('http://localhost:5173', [], 'production')).toBe(false);
    expect(isOriginAllowed('http://localhost:5173', [], 'development')).toBe(true);
    expect(isOriginAllowed('https://evil.example', [], 'development')).toBe(false);
    expect(
      isOriginAllowed('https://black-ledger.vercel.app/', ['https://black-ledger.vercel.app'], 'production')
    ).toBe(true);
    expect(
      isOriginAllowed('https://black-ledger.vercel.app.evil.com', ['https://black-ledger.vercel.app'], 'production')
    ).toBe(false);
  });

  it('2. getClientIp respects TRUST_PROXY_HOPS & createRateLimiter enforces sliding window and prunes stale buckets', () => {
    const sock = {
      handshake: {
        headers: { 'x-forwarded-for': '203.0.113.10, 198.51.100.2, 10.0.0.1' },
        address: '127.0.0.1',
      },
    };
    expect(getClientIp(sock, false, 1)).toBe('127.0.0.1');
    expect(getClientIp(sock, true, 1)).toBe('10.0.0.1');
    expect(getClientIp(sock, true, 2)).toBe('198.51.100.2');

    const limiter = createRateLimiter();
    expect(limiter.allow('ip1', 'act', 2, 1000, 1000)).toBe(true);
    expect(limiter.allow('ip1', 'act', 2, 1000, 1100)).toBe(true);
    expect(limiter.allow('ip1', 'act', 2, 1000, 1200)).toBe(false);
    // Sliding window frees slot after 1000ms
    expect(limiter.allow('ip1', 'act', 2, 1000, 2100)).toBe(true);
    // Stale bucket pruning clears idle entries
    expect(limiter.pruneStale(200_000)).toBe(1);
    expect(limiter.size()).toBe(0);
  });

  it('3. verifySlotToken supports rotation grace window & rejects expired/forged tokens; scrypt verifies room password', async () => {
    const oldTok = generateAuthToken();
    const newTok = generateAuthToken();
    const now = 1_000_000;
    const slot = makeSlot('p1', 'Alpha', newTok);
    slot.authTokenExpiresAt = now + 60_000;
    slot.prevAuthTokenHash = hashAuthToken(oldTok);
    slot.prevAuthTokenGraceUntil = now + 15_000;

    expect(verifySlotToken(slot, newTok, now)).toBe(true);
    expect(verifySlotToken(slot, oldTok, now + 5_000)).toBe(true);
    expect(verifySlotToken(slot, oldTok, now + 20_000)).toBe(false);
    expect(verifySlotToken(slot, 'forged', now)).toBe(false);
    expect(verifySlotToken(slot, newTok, now + 120_000)).toBe(false);

    const salt = '0123456789abcdef';
    const hash = await hashRoomPasswordAsync('secret-pass', salt);
    const dummyRoom = { passwordSalt: salt, passwordHash: hash } as Room;
    expect(await verifyRoomPasswordAsync(dummyRoom, 'secret-pass')).toBe(true);
    expect(await verifyRoomPasswordAsync(dummyRoom, 'wrong-pass')).toBe(false);
  });

  it('4. buildPlayerRoomUpdatePayload redacts rival pendingCity, rival origAvgCost & non-sandbox PRNG seed; clearGhostGodfather transfers seat', () => {
    const p1 = makeSlot('p1', 'Don A', 'tok1');
    const p2 = makeSlot('p2', 'Don B', 'tok2');
    p2.pendingTravel = { cityId: 'miami', withBribe: false };

    const sharedLots = [
      {
        id: 'wl-p1',
        cityId: 'bronx',
        commodityId: 'weed',
        sellerId: 'p1',
        sellerNameAr: 'Don A',
        sellerNameEn: 'Don A',
        isHuman: true,
        qty: 10,
        unitPrice: 80,
        origAvgCost: 42,
        priceTier: 'market' as const,
        purity: 1,
        createdDay: 1,
        expiresDay: 6,
      },
      {
        id: 'wl-p2',
        cityId: 'bronx',
        commodityId: 'cocaine',
        sellerId: 'p2',
        sellerNameAr: 'Don B',
        sellerNameEn: 'Don B',
        isHuman: true,
        qty: 5,
        unitPrice: 1500,
        origAvgCost: 900,
        priceTier: 'market' as const,
        purity: 1,
        createdDay: 1,
        expiresDay: 6,
      },
    ];
    p1.state.wholesaleListings = sharedLots;
    p2.state.wholesaleListings = sharedLots;

    const room: Room = {
      code: 'BL-TEST',
      hostPlayerId: 'p1',
      adminPlayerIds: [],
      isLocked: false,
      passwordSalt: null,
      passwordHash: null,
      kickedPlayerIds: [],
      durationMode: '90d',
      difficulty: 'medium',
      sandbox: false,
      sandboxPolicy: 'open',
      seed: 999999,
      prngState: 123456,
      day: 1,
      sharedSaturation: {},
      sharedThirst: {},
      sharedWholesaleListings: sharedLots,
      sharedMapEvents: [],
      rivals: p1.state.rivals,
      council: { ...createInitialCouncil(), godfatherId: 'p1', marketTaxActiveUntil: 10 },
      electionVotes: {},
      electionTimer: null,
      chatMessages: [],
      players: { p1, p2 },
    };

    const gov = getRoomGov(room);
    const lb = [
      { socketId: 'p1', name: 'Don A', role: 'host' as const, ready: false, gameOver: false, cityId: 'bronx', netWorth: 1000, rank: 1, isSnitch: false, pendingCity: null },
      { socketId: 'p2', name: 'Don B', role: 'member' as const, ready: false, gameOver: false, cityId: 'bronx', netWorth: 1000, rank: 1, isSnitch: false, pendingCity: 'miami' },
    ];
    const updateForP1 = buildPlayerRoomUpdatePayload(room, p1, lb, {
      pending: false,
      votedPlayerIds: [],
      totalHumans: 2,
      pendingNames: [],
      disconnectedPendingNames: [],
      deadlineTs: null,
    });

    expect(gov.hostPlayerId).toBe('p1');
    // Rival pendingCity MUST be redacted to null
    expect(updateForP1.leaderboard.find((e) => e.socketId === 'p2')?.pendingCity).toBeNull();
    // Non-sandbox room MUST mask seed & prngState
    expect(updateForP1.myState.seed).toBe(0);
    expect(updateForP1.myState.prngState).toBe(0);
    // Own listing retains origAvgCost; rival human listing strips origAvgCost (S3-03)
    expect(updateForP1.myState.wholesaleListings?.find((l) => l.id === 'wl-p1')?.origAvgCost).toBe(42);
    expect(updateForP1.myState.wholesaleListings?.find((l) => l.id === 'wl-p2')?.origAvgCost).toBeUndefined();

    // clearGhostGodfather & purgePlayerListings clean up departing Godfather
    clearGhostGodfather(room, 'p1');
    expect(room.council.godfatherId).not.toBe('p1');
    expect(room.council.marketTaxActiveUntil).toBe(0);
    purgePlayerListings(room, 'p1');
    expect(room.sharedWholesaleListings.some((l) => l.sellerId === 'p1')).toBe(false);
    expect(room.sharedWholesaleListings.some((l) => l.sellerId === 'p2')).toBe(true);
  });
});
