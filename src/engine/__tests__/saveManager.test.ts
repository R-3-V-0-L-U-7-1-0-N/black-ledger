import { beforeEach, describe, expect, it } from 'vitest';
import { createInitialState } from '../turnProcessor';
import { createRaidEncounter } from '../combat';
import {
  AUTOSAVE_KEY,
  LEGACY_AUTOSAVE_KEY,
  MANUAL_SLOTS_KEY,
  MAX_MANUAL_SLOTS,
  buildSaveEnvelope,
  deleteManualSlot,
  isCrisisLocked,
  loadFromManualSlot,
  parseAndValidateSaveFile,
  readAutoSave,
  readManualSlots,
  saveToManualSlot,
  serializeSaveFile,
  writeAutoSave,
} from '../../utils/saveManager';

// Lightweight in-memory Storage mock for Node Vitest environment
function installMemoryStorage() {
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
}

describe('Singleplayer Save & Load Manager (Integrity, Crisis Lock & .blsave)', () => {
  beforeEach(() => {
    installMemoryStorage();
  });

  it('writes & reads Auto-Save and migrates legacy black_ledger_v03_save seamlessly', () => {
    const s = createInitialState('90d', 9001, 'medium');
    localStorage.setItem(LEGACY_AUTOSAVE_KEY, JSON.stringify({ ...s, day: 12 }));

    const migrated = readAutoSave();
    expect(migrated).not.toBeNull();
    expect(migrated!.state.day).toBe(12);
    expect(migrated!.meta.integrity).toBe('standard');

    const wRes = writeAutoSave({ ...s, day: 19 }, true);
    expect(wRes.ok).toBe(true);
    expect(localStorage.getItem(AUTOSAVE_KEY)).toBeTruthy();

    const loaded = readAutoSave();
    expect(loaded!.state.day).toBe(19);
    expect(loaded!.meta.integrity).toBe('sandbox');
  });

  it('saves, loads, and deletes across 5 manual slots and stamps integrity accurately', () => {
    expect(readManualSlots().length).toBe(MAX_MANUAL_SLOTS);
    const s = { ...createInitialState('90d', 9002, 'hard'), day: 25, dirtyCash: 80_000 };

    const saved = saveToManualSlot(2, s, 'Tokyo Run', false);
    expect(saved.ok).toBe(true);
    expect(saved.envelope!.meta.label).toBe('Tokyo Run');
    expect(saved.envelope!.meta.integrity).toBe('standard');
    expect(localStorage.getItem(MANUAL_SLOTS_KEY)).toBeTruthy();

    const loaded = loadFromManualSlot(2);
    expect(loaded.ok).toBe(true);
    expect(loaded.envelope!.state.day).toBe(25);
    expect(loaded.envelope!.state.dirtyCash).toBe(80_000);

    const afterDel = deleteManualSlot(2);
    expect(afterDel[2]).toBeNull();
  });

  it('enforces Crisis Lock during Raids, Trials, and Elections', () => {
    const base = createInitialState('90d', 9003, 'medium');
    const raided = {
      ...base,
      activeRaid: createRaidEncounter(base, 'police', 't', 't'),
    };
    expect(isCrisisLocked(raided)).toBe(true);
    const resRaid = saveToManualSlot(0, raided, 'Cheeky Raid Save', false);
    expect(resRaid.ok).toBe(false);

    const election = {
      ...base,
      council: { ...base.council, electionPending: true },
    };
    expect(isCrisisLocked(election)).toBe(true);
    expect(saveToManualSlot(0, election, 'Election Save', false).ok).toBe(false);
  });

  it('enforces Ironman Mode on Legendary difficulty (blocks manual save slots)', () => {
    const leg = createInitialState('90d', 9004, 'legendary');
    const res = saveToManualSlot(0, leg, 'Legendary Checkpoint', false);
    expect(res.ok).toBe(false);
  });

  it('exports & validates .blsave files, refreshes expired election timers, and rejects corrupted files', () => {
    const s = createInitialState('90d', 9005, 'medium');
    const withExpiredElection = {
      ...s,
      day: 30,
      council: {
        ...s.council,
        electionPending: true,
        electionDeadlineTs: Date.now() - 60_000, // expired 1 min ago
      },
    };
    const env = buildSaveEnvelope(withExpiredElection, 'export', 'Day 30 Vote', false);
    const raw = serializeSaveFile(env);

    const imported = parseAndValidateSaveFile(raw);
    expect(imported.ok).toBe(true);
    expect(imported.envelope!.state.day).toBe(30);
    expect(imported.envelope!.state.council.electionDeadlineTs!).toBeGreaterThan(Date.now());

    // Corrupted / invalid payloads are cleanly rejected
    expect(parseAndValidateSaveFile('not json').ok).toBe(false);
    expect(parseAndValidateSaveFile('{}').ok).toBe(false);
    expect(parseAndValidateSaveFile('{"day": -5}').ok).toBe(false);
  });
});
