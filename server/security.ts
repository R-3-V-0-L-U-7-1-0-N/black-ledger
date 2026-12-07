import cors from 'cors';
import crypto from 'crypto';
import type express from 'express';
import { PlayerSlot, Room } from './types';
import { cleanStr } from './validation';

export const SECURITY_CONSTANTS = {
  maxSocketsPerIp: 16,
  authTokenTtlMs: 7 * 24 * 60 * 60 * 1000,
  tokenRotationGraceMs: 15_000,
  rateBucketStaleMs: 120_000,
  maxIpLen: 64,
  scryptKeyLen: 32,
} as const;

export function parseAllowedOrigins(rawEnv: string | undefined = process.env.ALLOWED_ORIGINS): string[] {
  return (rawEnv || '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

export function isOriginAllowed(
  origin: string | undefined,
  allowedOrigins: readonly string[],
  nodeEnv: string | undefined = process.env.NODE_ENV
): boolean {
  // Allow same-origin / non-browser health checks
  if (!origin) return true;
  const cleanOrigin = origin.replace(/\/+$/, '');
  if (allowedOrigins.length > 0) {
    return allowedOrigins.includes(cleanOrigin);
  }
  // Fail-closed in production when ALLOWED_ORIGINS is unset; allow localhost only in dev.
  if (nodeEnv !== 'production') {
    try {
      const url = new URL(cleanOrigin);
      if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function createCorsOptions(allowedOrigins: readonly string[]): cors.CorsOptions {
  return {
    origin: (origin, callback) => {
      if (isOriginAllowed(origin, allowedOrigins)) callback(null, true);
      else callback(new Error('Origin not allowed by CORS'));
    },
    methods: ['GET', 'POST'],
  };
}

/** Baseline defensive HTTP security headers for Express endpoints. */
export function securityHeadersMiddleware(
  _req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
}

export function getTrustProxyConfig(): { trustProxy: boolean; hops: number } {
  const trustProxy = process.env.TRUST_PROXY === 'true' || Boolean(process.env.RENDER);
  const hops = Math.max(1, Math.min(5, Math.floor(Number(process.env.TRUST_PROXY_HOPS) || 1)));
  return { trustProxy, hops };
}

export function getClientIp(
  socket: { handshake: { headers: Record<string, unknown>; address?: string } },
  trustProxy: boolean,
  trustProxyHops: number
): string {
  if (trustProxy) {
    const xff = socket.handshake.headers['x-forwarded-for'];
    if (typeof xff === 'string' && xff.trim()) {
      const parts = xff
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (parts.length > 0) {
        const idx = Math.max(0, parts.length - Math.max(1, trustProxyHops));
        return parts[idx].slice(0, SECURITY_CONSTANTS.maxIpLen);
      }
    }
  }
  return (socket.handshake.address || 'unknown').slice(0, SECURITY_CONSTANTS.maxIpLen);
}

export function hashClientIp(ip: string, salt: string): string {
  return crypto.createHash('sha256').update(`${salt}:${ip}`).digest('hex').slice(0, 32);
}

interface RateBucket {
  timestamps: number[];
  lastHit: number;
}

export interface RateLimiter {
  allow(clientKey: string, actionKey: string, maxHits: number, windowMs: number, now?: number): boolean;
  pruneStale(now?: number): number;
  size(): number;
}

export function createRateLimiter(): RateLimiter {
  const buckets = new Map<string, RateBucket>();

  return {
    allow(clientKey, actionKey, maxHits, windowMs, now = Date.now()): boolean {
      const key = `${clientKey}:${actionKey}`;
      const bucket = buckets.get(key) || { timestamps: [], lastHit: now };
      bucket.timestamps = bucket.timestamps.filter((t) => now - t < windowMs);
      bucket.lastHit = now;
      if (bucket.timestamps.length >= maxHits) {
        buckets.set(key, bucket);
        return false;
      }
      bucket.timestamps.push(now);
      buckets.set(key, bucket);
      return true;
    },

    pruneStale(now = Date.now()): number {
      const cutoff = now - SECURITY_CONSTANTS.rateBucketStaleMs;
      let removed = 0;
      for (const [key, bucket] of buckets.entries()) {
        if (bucket.lastHit < cutoff) {
          buckets.delete(key);
          removed += 1;
        }
      }
      return removed;
    },

    size(): number {
      return buckets.size;
    },
  };
}

export function generateAuthToken(): string {
  return crypto.randomBytes(24).toString('hex');
}

export function hashAuthToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function tokensMatch(expected: string, provided?: string): boolean {
  if (!expected || !provided || expected.length !== provided.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(provided));
  } catch {
    return false;
  }
}

export function verifySlotToken(
  slot: PlayerSlot,
  provided?: string,
  now: number = Date.now()
): boolean {
  if (typeof provided !== 'string' || !provided) return false;
  if (slot.authTokenExpiresAt && now > slot.authTokenExpiresAt) return false;
  const providedHash = hashAuthToken(provided);
  if (tokensMatch(slot.authTokenHash, providedHash)) return true;
  if (
    slot.prevAuthTokenHash &&
    slot.prevAuthTokenGraceUntil &&
    now <= slot.prevAuthTokenGraceUntil &&
    tokensMatch(slot.prevAuthTokenHash, providedHash)
  ) {
    return true;
  }
  return false;
}

export function hashRoomPasswordAsync(password: string, salt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, SECURITY_CONSTANTS.scryptKeyLen, (err, derived) => {
      if (err) reject(err);
      else resolve(derived.toString('hex'));
    });
  });
}

export async function verifyRoomPasswordAsync(room: Room, provided?: string): Promise<boolean> {
  if (!room.passwordHash || !room.passwordSalt) return true;
  if (typeof provided !== 'string' || !provided) return false;
  const candidate = await hashRoomPasswordAsync(provided.trim().slice(0, 32), room.passwordSalt);
  return tokensMatch(room.passwordHash, candidate);
}

/**
 * Authenticated slot lookup: verifies room membership, socket identity & secret authToken (anti-IDOR).
 */
export function authenticatePlayerSlot(
  room: Room,
  socket: { id: string; rooms: Set<string> },
  playerId?: string,
  authToken?: string
): PlayerSlot | null {
  if (!socket.rooms.has(room.code)) return null;
  const cleanPid = cleanStr(playerId, 48);
  const slot =
    (cleanPid ? room.players[cleanPid] : undefined) ||
    Object.values(room.players).find((p) => p.socketId === socket.id);
  if (!slot) return null;
  if (!verifySlotToken(slot, authToken)) return null;
  if (slot.socketId !== socket.id) return null;
  if (!slot.connected) {
    slot.connected = true;
    slot.disconnectedAt = null;
  }
  return slot;
}
