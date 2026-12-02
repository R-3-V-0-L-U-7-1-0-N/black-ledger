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

const LOCAL_STORE_PATH = path.resolve(process.cwd(), 'server', '.rooms-store.json');
const SAVE_DEBOUNCE_MS = 1200;

export function createRoomStore(): RoomStore {
  const dbUrl = process.env.DATABASE_URL?.trim();
  const usePostgres = Boolean(dbUrl);

  let pool: Pool | null = null;
  const pendingTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const pendingPayloads = new Map<string, unknown>();
  let localCache: Record<string, unknown> = {};
  let localWriteQueue: Promise<void> = Promise.resolve();

  const writeRoomNow = async (code: string, data: unknown): Promise<void> => {
    if (pool) {
      const payloadJson = JSON.stringify(data);
      const sql = `INSERT INTO black_ledger_rooms (code, payload, updated_at)
         VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (code)
         DO UPDATE SET payload = EXCLUDED.payload, updated_at = NOW()`;
      try {
        await pool.query(sql, [code, payloadJson]);
      } catch (firstErr) {
        console.warn(`[Store] Transient Postgres write error for room ${code}, retrying once...`, firstErr);
        await new Promise<void>((resolve) => setTimeout(resolve, 500));
        await pool.query(sql, [code, payloadJson]);
      }
      return;
    }

    localCache[code] = data;
    const snapshot = JSON.stringify(localCache);
    localWriteQueue = localWriteQueue
      .then(async () => {
        await fs.mkdir(path.dirname(LOCAL_STORE_PATH), { recursive: true });
        await fs.writeFile(LOCAL_STORE_PATH, snapshot, 'utf8');
      })
      .catch((err) => {
        console.error('[Store] Local file write failed:', err);
      });
    await localWriteQueue;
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
          '[Store] DATABASE_URL not set — using local file fallback (server/.rooms-store.json).'
        );
      }
    },

    async loadAll<T>(): Promise<Record<string, T>> {
      if (pool) {
        const res = await pool.query<{ code: string; payload: T }>(
          `SELECT code, payload FROM black_ledger_rooms`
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
      pendingPayloads.set(code, data);
      const existing = pendingTimers.get(code);
      if (existing) clearTimeout(existing);

      const timer = setTimeout(() => {
        pendingTimers.delete(code);
        const latest = pendingPayloads.get(code);
        pendingPayloads.delete(code);
        if (latest !== undefined) {
          writeRoomNow(code, latest).catch((err) => {
            console.error(`[Store] Failed to persist room ${code}:`, err);
          });
        }
      }, SAVE_DEBOUNCE_MS);
      pendingTimers.set(code, timer);
    },

    async deleteRoom(code: string): Promise<void> {
      const existing = pendingTimers.get(code);
      if (existing) {
        clearTimeout(existing);
        pendingTimers.delete(code);
      }
      pendingPayloads.delete(code);

      if (pool) {
        await pool.query(`DELETE FROM black_ledger_rooms WHERE code = $1`, [code]);
        return;
      }

      delete localCache[code];
      const snapshot = JSON.stringify(localCache);
      localWriteQueue = localWriteQueue
        .then(async () => {
          await fs.mkdir(path.dirname(LOCAL_STORE_PATH), { recursive: true });
          await fs.writeFile(LOCAL_STORE_PATH, snapshot, 'utf8');
        })
        .catch(() => {});
      await localWriteQueue;
    },

    async flushAll(): Promise<void> {
      const tasks: Promise<void>[] = [];
      for (const [code, timer] of pendingTimers.entries()) {
        clearTimeout(timer);
        pendingTimers.delete(code);
        const payload = pendingPayloads.get(code);
        pendingPayloads.delete(code);
        if (payload !== undefined) {
          tasks.push(writeRoomNow(code, payload));
        }
      }
      await Promise.allSettled(tasks);
      if (pool) {
        await pool.end().catch(() => {});
      }
    },
  };
}
