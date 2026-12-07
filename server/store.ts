import fs from 'fs/promises';
import path from 'path';
import { Pool } from 'pg';
import { createLogger } from './logger';

export interface StoreHealthStatus {
  ok: boolean;
  mode: 'postgres' | 'file';
  latencyMs: number;
  error?: string;
}

export interface RoomStore {
  mode: 'postgres' | 'file';
  init(): Promise<void>;
  loadAll<T>(): Promise<Record<string, T>>;
  scheduleSave(code: string, data: unknown): void;
  deleteRoom(code: string): Promise<void>;
  flushAll(): Promise<void>;
  healthCheck(): Promise<StoreHealthStatus>;
  getStorePath(): string;
}

const SAVE_DEBOUNCE_MS = 1200;
const SAVE_MAX_WAIT_MS = 10_000;
const STALE_ROOM_HOURS = 24;
const PG_POOL_MAX = 5;
const PG_TIMEOUT_MS = 5_000;
const PG_RETRY_DELAY_MS = 500;
const MAX_LOADED_ROOMS = 200;

const log = createLogger('store');

function resolveLocalStorePath(): string {
  return (
    process.env.ROOM_STORE_PATH?.trim() ||
    path.resolve(process.cwd(), 'server', '.rooms-store.json')
  );
}

export function createRoomStore(): RoomStore {
  const dbUrl = process.env.DATABASE_URL?.trim();
  const usePostgres = Boolean(dbUrl);
  // P1 Fix: Resolve ROOM_STORE_PATH per store instance instead of freezing at module load time!
  const localStorePath = resolveLocalStorePath();

  let pool: Pool | null = null;
  const pendingTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const pendingPayloads = new Map<string, unknown>();
  const pendingFirstAt = new Map<string, number>();
  const roomQueues = new Map<string, Promise<void>>();
  // L3 Fencing Token Pattern: replaces unbounded `deletedRooms` Set (0 memory leak across long uptimes!)
  const roomGen = new Map<string, number>();
  let localCache: Record<string, unknown> = {};
  let localWriteQueue: Promise<void> = Promise.resolve();
  let tempFileSeq = 0;

  const bumpGen = (code: string): number => {
    const next = (roomGen.get(code) ?? 0) + 1;
    roomGen.set(code, next);
    return next;
  };

  const cleanupGenIfIdle = (code: string, expectedGen: number): void => {
    if (
      roomGen.get(code) === expectedGen &&
      !pendingTimers.has(code) &&
      !pendingPayloads.has(code) &&
      !roomQueues.has(code)
    ) {
      roomGen.delete(code);
    }
  };

  const enqueueRoomOp = (code: string, expectedGen: number, task: () => Promise<void>): Promise<void> => {
    const prev = roomQueues.get(code) ?? Promise.resolve();
    const next = prev
      .catch(() => {})
      .then(task)
      .finally(() => {
        if (roomQueues.get(code) === next) {
          roomQueues.delete(code);
        }
        cleanupGenIfIdle(code, expectedGen);
      });
    roomQueues.set(code, next);
    return next;
  };

  const writeLocalFileAtomic = (snapshot: string): Promise<void> => {
    const seq = ++tempFileSeq;
    const tmpPath = `${localStorePath}.${process.pid}.${seq}.tmp`;
    localWriteQueue = localWriteQueue
      .then(async () => {
        await fs.mkdir(path.dirname(localStorePath), { recursive: true });
        await fs.writeFile(tmpPath, snapshot, 'utf8');
        await fs.rename(tmpPath, localStorePath);
      })
      .catch(async (err) => {
        await fs.rm(tmpPath, { force: true }).catch(() => {});
        log.error('Local atomic file write failed', { path: localStorePath, err });
      });
    return localWriteQueue;
  };

  /** Executes a Postgres write inside an explicit transaction (`BEGIN` / `COMMIT` / `ROLLBACK`). */
  const runPgTransaction = async (
    pgPool: Pool,
    sql: string,
    params: unknown[]
  ): Promise<void> => {
    const client = await pgPool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql, params);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  };

  const writeRoomNow = async (code: string, data: unknown, writeGen: number): Promise<void> => {
    if (roomGen.get(code) !== writeGen) return;
    if (pool) {
      const payloadJson = JSON.stringify(data);
      const sql = `INSERT INTO black_ledger_rooms (code, payload, updated_at)
         VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (code)
         DO UPDATE SET payload = EXCLUDED.payload, updated_at = NOW()`;
      try {
        await runPgTransaction(pool, sql, [code, payloadJson]);
      } catch (firstErr) {
        if (roomGen.get(code) !== writeGen) return;
        log.warn('Transient Postgres write error; retrying once', { code, err: firstErr });
        await new Promise<void>((resolve) => setTimeout(resolve, PG_RETRY_DELAY_MS));
        if (roomGen.get(code) !== writeGen) return;
        await runPgTransaction(pool, sql, [code, payloadJson]);
      }
      return;
    }

    localCache[code] = data;
    await writeLocalFileAtomic(JSON.stringify(localCache));
  };

  return {
    mode: usePostgres ? 'postgres' : 'file',

    getStorePath(): string {
      return usePostgres ? 'postgres://black_ledger_rooms' : localStorePath;
    },

    async init(): Promise<void> {
      if (usePostgres && dbUrl) {
        pool = new Pool({
          connectionString: dbUrl,
          ssl:
            process.env.DATABASE_SSL === 'false'
              ? false
              : {
                  rejectUnauthorized:
                    process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== 'false',
                },
          max: PG_POOL_MAX,
          connectionTimeoutMillis: PG_TIMEOUT_MS,
          statement_timeout: PG_TIMEOUT_MS,
        });
        pool.on('error', (err: Error) => {
          log.error('PostgreSQL idle pool client error (auto-recovering)', { err });
        });
        await runPgTransaction(
          pool,
          `CREATE TABLE IF NOT EXISTS black_ledger_rooms (
            code TEXT PRIMARY KEY,
            payload JSONB NOT NULL,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          )`,
          []
        );
        log.info('PostgreSQL persistence initialized');
      } else {
        try {
          const raw = await fs.readFile(localStorePath, 'utf8');
          const parsed: unknown = JSON.parse(raw);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            localCache = parsed as Record<string, unknown>;
          } else {
            localCache = {};
          }
        } catch {
          localCache = {};
        }
        log.info('DATABASE_URL not set — using local atomic file fallback', {
          path: localStorePath,
        });
      }
    },

    async healthCheck(): Promise<StoreHealthStatus> {
      const start = Date.now();
      if (pool) {
        try {
          await pool.query('SELECT 1');
          return { ok: true, mode: 'postgres', latencyMs: Date.now() - start };
        } catch (err) {
          return {
            ok: false,
            mode: 'postgres',
            latencyMs: Date.now() - start,
            error: err instanceof Error ? err.message : String(err),
          };
        }
      }
      try {
        await fs.mkdir(path.dirname(localStorePath), { recursive: true });
        return { ok: true, mode: 'file', latencyMs: Date.now() - start };
      } catch (err) {
        return {
          ok: false,
          mode: 'file',
          latencyMs: Date.now() - start,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    },

    async loadAll<T>(): Promise<Record<string, T>> {
      if (pool) {
        await pool
          .query(
            `DELETE FROM black_ledger_rooms WHERE updated_at < NOW() - ($1::int * INTERVAL '1 hour')`,
            [STALE_ROOM_HOURS]
          )
          .catch((err) => {
            log.warn('Failed to prune stale rooms', { err });
          });
        const res = await pool.query<{ code: string; payload: T }>(
          `SELECT code, payload FROM black_ledger_rooms ORDER BY updated_at DESC LIMIT $1`,
          [MAX_LOADED_ROOMS]
        );
        const out: Record<string, T> = {};
        for (const row of res.rows) {
          out[row.code] = row.payload;
        }
        return out;
      }
      return { ...(localCache as Record<string, T>) };
    },

    scheduleSave(code: string, data: unknown): void {
      const saveGen = bumpGen(code);
      pendingPayloads.set(code, data);
      const now = Date.now();
      const firstAt = pendingFirstAt.get(code) ?? now;
      if (!pendingFirstAt.has(code)) pendingFirstAt.set(code, now);

      const existing = pendingTimers.get(code);
      if (existing) clearTimeout(existing);

      const flushCode = () => {
        pendingTimers.delete(code);
        pendingFirstAt.delete(code);
        const latest = pendingPayloads.get(code);
        pendingPayloads.delete(code);
        if (latest !== undefined && roomGen.get(code) === saveGen) {
          enqueueRoomOp(code, saveGen, () => writeRoomNow(code, latest, saveGen)).catch((err) => {
            log.error('Failed to persist room', { code, err });
          });
        }
      };

      if (now - firstAt >= SAVE_MAX_WAIT_MS) {
        flushCode();
        return;
      }

      const delay = Math.min(SAVE_DEBOUNCE_MS, Math.max(10, SAVE_MAX_WAIT_MS - (now - firstAt)));
      const timer = setTimeout(flushCode, delay);
      pendingTimers.set(code, timer);
    },

    async deleteRoom(code: string): Promise<void> {
      const delGen = bumpGen(code);
      const existing = pendingTimers.get(code);
      if (existing) {
        clearTimeout(existing);
        pendingTimers.delete(code);
      }
      pendingPayloads.delete(code);
      pendingFirstAt.delete(code);

      await enqueueRoomOp(code, delGen, async () => {
        // If a newer scheduleSave re-created this room code before delete ran, do not delete the new room!
        if (roomGen.get(code) !== delGen) return;
        if (pool) {
          await runPgTransaction(pool, `DELETE FROM black_ledger_rooms WHERE code = $1`, [code]);
          return;
        }
        delete localCache[code];
        await writeLocalFileAtomic(JSON.stringify(localCache));
      });
    },

    async flushAll(): Promise<void> {
      for (const [code, timer] of pendingTimers.entries()) {
        clearTimeout(timer);
        pendingTimers.delete(code);
        pendingFirstAt.delete(code);
        const payload = pendingPayloads.get(code);
        pendingPayloads.delete(code);
        const currentGen = roomGen.get(code);
        if (payload !== undefined && currentGen !== undefined) {
          void enqueueRoomOp(code, currentGen, () => writeRoomNow(code, payload, currentGen));
        }
      }
      await Promise.allSettled(Array.from(roomQueues.values()));
      await localWriteQueue.catch(() => {});
      if (pool) {
        await pool.end().catch(() => {});
        pool = null;
      }
    },
  };
}
