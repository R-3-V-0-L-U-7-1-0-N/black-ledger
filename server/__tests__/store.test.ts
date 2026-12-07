import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { createRoomStore } from '../store';

describe('Server Persistence Store Seal (server/store.ts) — Dynamic Path, Atomic Flush, Fencing & Health', () => {
  const tempFiles: string[] = [];

  afterEach(async () => {
    delete process.env.ROOM_STORE_PATH;
    delete process.env.DATABASE_URL;
    for (const f of tempFiles.splice(0)) {
      await fs.rm(f, { force: true }).catch(() => {});
      await fs.rm(`${f}.tmp`, { force: true }).catch(() => {});
    }
  });

  it('persists rooms atomically to dynamic ROOM_STORE_PATH, reloads cleanly, and cancels pending saves on deleteRoom', async () => {
    const tmpPath = path.join(os.tmpdir(), `bl-store-test-${Date.now()}-${Math.random().toString(16).slice(2)}.json`);
    tempFiles.push(tmpPath);
    delete process.env.DATABASE_URL;
    process.env.ROOM_STORE_PATH = tmpPath;

    const store = createRoomStore();
    expect(store.mode).toBe('file');
    // P1 Fix Verification: store MUST honor runtime ROOM_STORE_PATH rather than frozen module-load path!
    expect(store.getStorePath()).toBe(tmpPath);
    await store.init();

    const health = await store.healthCheck();
    expect(health.ok).toBe(true);
    expect(health.mode).toBe('file');

    store.scheduleSave('BL-TEST', { code: 'BL-TEST', day: 5 });
    store.scheduleSave('BL-DEL1', { code: 'BL-DEL1', day: 2 });
    await store.deleteRoom('BL-DEL1');
    await store.flushAll();

    // Confirm file actually exists at tmpPath on disk!
    const rawDisk = await fs.readFile(tmpPath, 'utf8');
    expect(rawDisk).toContain('BL-TEST');
    expect(rawDisk).not.toContain('BL-DEL1');

    const store2 = createRoomStore();
    await store2.init();
    const loaded = await store2.loadAll<{ code: string; day: number }>();
    expect(loaded['BL-TEST']?.day).toBe(5);
    expect(loaded['BL-DEL1']).toBeUndefined();
    await store2.flushAll();
  });

  it('coalesces rapid sequential writes to latest snapshot and handles delete -> recreate fencing cleanly', async () => {
    const tmpPath = path.join(os.tmpdir(), `bl-store-coal-${Date.now()}-${Math.random().toString(16).slice(2)}.json`);
    tempFiles.push(tmpPath);
    delete process.env.DATABASE_URL;
    process.env.ROOM_STORE_PATH = tmpPath;

    const store = createRoomStore();
    await store.init();
    for (let d = 1; d <= 20; d++) {
      store.scheduleSave('BL-COAL', { code: 'BL-COAL', day: d });
    }
    await store.flushAll();

    const storeReload = createRoomStore();
    await storeReload.init();
    const loaded = await storeReload.loadAll<{ code: string; day: number }>();
    expect(loaded['BL-COAL']?.day).toBe(20);

    // Repeated deleteRoom stays resilient
    await storeReload.deleteRoom('BL-COAL');
    await storeReload.deleteRoom('BL-COAL');

    // Re-creating the same room code after deleteRoom MUST succeed (generation fencing!)
    storeReload.scheduleSave('BL-COAL', { code: 'BL-COAL', day: 99 });
    await storeReload.flushAll();

    const storeAfterRecreate = createRoomStore();
    await storeAfterRecreate.init();
    const afterRec = await storeAfterRecreate.loadAll<{ code: string; day: number }>();
    expect(afterRec['BL-COAL']?.day).toBe(99);
    await storeAfterRecreate.flushAll();
  });

  it('handles corrupted array/invalid JSON file gracefully on init without throwing', async () => {
    const tmpPath = path.join(os.tmpdir(), `bl-store-corrupt-${Date.now()}-${Math.random().toString(16).slice(2)}.json`);
    tempFiles.push(tmpPath);
    await fs.writeFile(tmpPath, '["not-a-room-map"]', 'utf8');
    delete process.env.DATABASE_URL;
    process.env.ROOM_STORE_PATH = tmpPath;

    const store = createRoomStore();
    await store.init();
    const loaded = await store.loadAll<unknown>();
    expect(loaded).toEqual({});
    await store.flushAll();
  });
});
