import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { createRoomStore } from '../store';

describe('Server Persistence Store Seal (server/store.ts) — Atomic File Flush & Delete Cancellation', () => {
  const tempFiles: string[] = [];

  afterEach(async () => {
    delete process.env.ROOM_STORE_PATH;
    delete process.env.DATABASE_URL;
    for (const f of tempFiles.splice(0)) {
      await fs.rm(f, { force: true }).catch(() => {});
      await fs.rm(`${f}.tmp`, { force: true }).catch(() => {});
    }
  });

  it('persists rooms atomically on flushAll, reloads cleanly, and cancels pending saves on deleteRoom', async () => {
    const tmpPath = path.join(os.tmpdir(), `bl-store-test-${Date.now()}-${Math.random().toString(16).slice(2)}.json`);
    tempFiles.push(tmpPath);
    delete process.env.DATABASE_URL;
    process.env.ROOM_STORE_PATH = tmpPath;

    const store = createRoomStore();
    expect(store.mode).toBe('file');
    await store.init();

    store.scheduleSave('BL-TEST', { code: 'BL-TEST', day: 5 });
    store.scheduleSave('BL-DEL1', { code: 'BL-DEL1', day: 2 });
    await store.deleteRoom('BL-DEL1');
    await store.flushAll();

    const store2 = createRoomStore();
    await store2.init();
    const loaded = await store2.loadAll<{ code: string; day: number }>();
    expect(loaded['BL-TEST']?.day).toBe(5);
    expect(loaded['BL-DEL1']).toBeUndefined();
    await store2.flushAll();
  });
});
