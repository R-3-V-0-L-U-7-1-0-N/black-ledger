import fs from 'fs/promises';
import path from 'path';
import { Pool } from 'pg';

export interface RoomStore {
  mode: 'postgres' | 'file';
  init(): Promise<void>;
  loadAll<T>(): Promise<Record<string, T>>;
  scheduleSave(code: string, data: unknown): void;
  deleteRoom(code: string): Promise<void>;
  flushAll(): Promise<void>;
}

const LOCAL_STORE_PATH =
  process.env.ROOM_STORE_PATH?.trim() ||
  path.resolve(process.cwd(), 'server', '.rooms-store.json');
const SAVE_DEBOUNCE_MS = 1200;
const SAVE_MAX_WAIT_MS = 10_000;
const STALE_ROOM_HOURS = 24;

export function createRoomStore(): RoomStore {
  const dbUrl = process.env.DATABASE_URL?.trim();
  const usePostgres = Boolean(dbUrl);

  let pool: Pool | null = null;
  const pendingTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const pendingPayloads = new Map<string, unknown>();
  const pendingFirstAt = new Map<string, number>();
  const roomQueues = new Map<string, Promise<void>>();
  const deletedRooms = new Set<string>();
  let localCache: Record<string, unknown> = {};
  let localWriteQueue: Promise<void> = Promise.resolve();

  const enqueueRoomOp = (code: string, task: () => Promise<void>): Promise<void> => {
    const prev = roomQueues.get(code) ?? Promise.resolve();
    const next = prev
      .catch(() => {})
      .then(task)
      .finally(() => {
        if (roomQueues.get(code) === next) {
          roomQueues.delete(code);
        }
      });
    roomQueues.set(code, next);
    return next;
  };

  const writeLocalFileAtomic = (snapshot: string): Promise<void> => {
    const tmpPath = `${LOCAL_STORE_PATH}.tmp`;
    localWriteQueue = localWriteQueue
      .then(async () => {
        await fs.mkdir(path.dirname(LOCAL_STORE_PATH), { recursive: true });
        await fs.writeFile(tmpPath, snapshot, 'utf8');
        await fs.rename(tmpPath, LOCAL_STORE_PATH);
      })
      .catch((err) => {
        console.error('[Store] Local atomic file write failed:', err);
      });
    return localWriteQueue;
  };

  const writeRoomNow = async (code: string, data: unknown): Promise<void> => {
    if (deletedRooms.has(code)) return;
    if (pool) {
      const payloadJson = JSON.stringify(data);
      const sql = `INSERT INTO black_ledger_rooms (code, payload, updated_at)
         VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (code)
         DO UPDATE SET payload = EXCLUDED.payload, updated_at = NOW()`;
      try {
        await pool.query(sql, [code, payloadJson]);
      } catch (firstErr) {
        if (deletedRooms.has(code)) return;
        console.warn(`[Store] Transient Postgres write error for room ${code}, retrying once...`, firstErr);
        await new Promise<void>((resolve) => setTimeout(resolve, 500));
        if (deletedRooms.has(code)) return;
        await pool.query(sql, [code, payloadJson]);
      }
      return;
    }

    localCache[code] = data;
    await writeLocalFileAtomic(JSON.stringify(localCache));
  };

  return {
    mode: usePostgres ? 'postgres' : 'file',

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
          max: 5,
        });
        pool.on('error', (err: Error) => {
          console.error('[Store] PostgreSQL idle pool client error (auto-recovering):', err);
        });
        await pool.query(`
          CREATE TABLE IF NOT EXISTS black_ledger_rooms (
            code TEXT PRIMARY KEY,
            payload JSONB NOT NULL,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          )
        `);
        console.log('[Store] PostgreSQL persistence initialized.');
      } else {
        try {
          const raw = await fs.readFile(LOCAL_STORE_PATH, 'utf8');
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            localCache = parsed as Record<string, unknown>;
          }
        } catch {
          localCache = {};
        }
        console.log(
          '[Store] DATABASE_URL not set — using local atomic file fallback (server/.rooms-store.json).'
        );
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
            console.warn('[Store] Failed to prune stale rooms:', err);
          });
        const res = await pool.query<{ code: string; payload: T }>(
          `SELECT code, payload FROM black_ledger_rooms ORDER BY updated_at DESC LIMIT 200`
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
      deletedRooms.delete(code);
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
        if (latest !== undefined && !deletedRooms.has(code)) {
          enqueueRoomOp(code, () => writeRoomNow(code, latest)).catch((err) => {
            console.error(`[Store] Failed to persist room ${code}:`, err);
          });
        }
      };

      // P3-08 Anti-Starvation: Force persistence once SAVE_MAX_WAIT_MS elapses even under continuous room traffic!
      if (now - firstAt >= SAVE_MAX_WAIT_MS) {
        flushCode();
        return;
      }

      const delay = Math.min(SAVE_DEBOUNCE_MS, Math.max(10, SAVE_MAX_WAIT_MS - (now - firstAt)));
      const timer = setTimeout(flushCode, delay);
      pendingTimers.set(code, timer);
    },

    async deleteRoom(code: string): Promise<void> {
      deletedRooms.add(code);
      const existing = pendingTimers.get(code);
      if (existing) {
        clearTimeout(existing);
        pendingTimers.delete(code);
      }
      pendingPayloads.delete(code);
      pendingFirstAt.delete(code);

      await enqueueRoomOp(code, async () => {
        if (pool) {
          await pool.query(`DELETE FROM black_ledger_rooms WHERE code = $1`, [code]);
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
        if (payload !== undefined && !deletedRooms.has(code)) {
          void enqueueRoomOp(code, () => writeRoomNow(code, payload));
        }
      }
      // P3-08 Fix: Await all per-room queues FIRST (which may schedule localWriteQueue), then await final localWriteQueue!
      await Promise.allSettled(Array.from(roomQueues.values()));
      await localWriteQueue.catch(() => {});
      if (pool) {
        await pool.end().catch(() => {});
      }
    },
  };
}
