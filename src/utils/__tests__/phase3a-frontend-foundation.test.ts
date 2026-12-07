import { beforeEach, describe, expect, it } from 'vitest';
import { createInitialState } from '../../engine/turnProcessor';
import { formatMoney, formatSignedMoney, formatSignedNumber } from '../format';
import {
  buildSaveEnvelope,
  hydrateSavedState,
  parseAndValidateSaveFile,
  serializeSaveFile,
} from '../saveManager';
import {
  DEFAULT_LOCAL_SERVER_URL,
  DEFAULT_PRODUCTION_SERVER_URL,
  resolveServerUrl,
} from '../serverConfig';
import { SFX, isSfxMuted, setSfxMuted, toggleSfxMuted } from '../sound';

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

describe('Phase 3A — Frontend Utils Foundation Seal (Format, Sound, ServerConfig & Deep Save Sanitization)', () => {
  beforeEach(() => {
    installMemoryStorage();
    setSfxMuted(false);
  });

  it('1. format.ts eliminates negative-zero ("$-0") bugs and handles NaN/Infinity cleanly', () => {
    expect(formatMoney(-0.1)).toBe('$0');
    expect(formatMoney(-0)).toBe('$0');
    expect(formatMoney(-1250)).toBe('-$1,250');
    expect(formatMoney(Number.NaN)).toBe('$0');
    expect(formatSignedMoney(-0.2)).toBe('$0');
    expect(formatSignedMoney(500)).toBe('+$500');
    expect(formatSignedMoney(-500)).toBe('-$500');
    expect(formatSignedNumber(-0)).toBe('0');
    expect(formatSignedNumber(Number.POSITIVE_INFINITY)).toBe('0');
    expect(formatSignedNumber(7)).toBe('+7');
  });

  it('2. sound.ts persists mute state cleanly & serverConfig.ts resolves env/native/local URLs', () => {
    expect(isSfxMuted()).toBe(false);
    expect(toggleSfxMuted()).toBe(true);
    expect(isSfxMuted()).toBe(true);
    expect(() => SFX.cash()).not.toThrow();
    setSfxMuted(false);
    expect(isSfxMuted()).toBe(false);

    expect(resolveServerUrl('https://custom.example.com///', false)).toBe('https://custom.example.com');
    expect(resolveServerUrl(undefined, true)).toBe(DEFAULT_PRODUCTION_SERVER_URL);
    expect(resolveServerUrl('', false)).toBe(DEFAULT_LOCAL_SERVER_URL);
  });

  it('3. saveManager.ts deep-sanitizes tampered CDs, Bonds, WholesaleListings, streetBoughtToday & oversized pagerLog', () => {
    const base = createInitialState('90d', 30101, 'medium');
    const tampered = {
      ...base,
      bank: {
        ...base.bank,
        cds: [
          {
            id: 'cd-tampered',
            principal: 10_000,
            rate: Number.POSITIVE_INFINITY,
            termDays: -5,
            startDay: -10,
            maturityDay: Number.NaN,
          },
          { id: 'cd-neg', principal: -5000, rate: 0.1, termDays: 30, startDay: 1, maturityDay: 31 },
        ],
        bonds: [
          {
            id: 'bond-tampered',
            kind: 'forged_kind' as 'gov',
            principal: 25_000,
            monthlyCouponRate: 999,
            startDay: 1,
            maturityDay: Number.NaN,
            lastCouponDay: Number.NaN,
          },
        ],
      },
      wholesaleListings: [
        {
          id: 'wl-tampered',
          cityId: 'bronx',
          commodityId: 'weed',
          sellerId: 'p1',
          sellerNameAr: 'تاجر',
          sellerNameEn: 'Broker',
          isHuman: true,
          qty: 10,
          unitPrice: -999,
          purity: 99,
          priceTier: 'hacked' as 'market',
          createdDay: -2,
          expiresDay: Number.NaN,
        },
      ],
      streetBoughtToday: {
        weed: 15,
        cocaine: Number.NaN,
        nonexistent_drug: 50,
      },
      pagerLog: Array.from({ length: 120 }, (_, i) => ({
        id: `m-${i}`,
        day: i + 1,
        type: (i === 0 ? 'invalid_type' : 'info') as 'info',
        textAr: `رسالة ${i}`,
        textEn: `Msg ${i}`,
      })),
    };

    const hydrated = hydrateSavedState(tampered);

    // Invalid negative CD dropped; tampered CD clamped to safe bounds
    expect(hydrated.bank.cds.length).toBe(1);
    expect(hydrated.bank.cds[0].rate).toBeLessThanOrEqual(1);
    expect(hydrated.bank.cds[0].maturityDay).toBeGreaterThan(hydrated.bank.cds[0].startDay);

    // Tampered Bond sanitized to valid kind & bounded coupon rate
    expect(hydrated.bank.bonds.length).toBe(1);
    expect(hydrated.bank.bonds[0].kind).toBe('gov');
    expect(hydrated.bank.bonds[0].monthlyCouponRate).toBeLessThanOrEqual(0.5);

    // Tampered wholesale listing clamped cleanly
    expect(hydrated.wholesaleListings?.length).toBe(1);
    expect(hydrated.wholesaleListings?.[0].unitPrice).toBeGreaterThanOrEqual(1);
    expect(hydrated.wholesaleListings?.[0].purity).toBeLessThanOrEqual(2);
    expect(hydrated.wholesaleListings?.[0].priceTier).toBe('market');

    // streetBoughtToday keeps only valid positive commodity counts
    expect(hydrated.streetBoughtToday).toEqual({ weed: 15 });

    // pagerLog capped at 80 & invalid type normalized to 'info'
    expect(hydrated.pagerLog.length).toBe(80);
    expect(hydrated.pagerLog[0].type).toBe('info');

    // Tampered integrity seal on a Legendary export forces sandbox integrity flag
    const leg = createInitialState('90d', 30102, 'legendary');
    const env = buildSaveEnvelope(leg, 'exp', 'Leg Run', false);
    const tamperedJson = serializeSaveFile(env).replace('"dirtyCash": 2200', '"dirtyCash": 9999999');
    const parsed = parseAndValidateSaveFile(tamperedJson);
    expect(parsed.ok).toBe(true);
    expect(parsed.envelope?.meta.integrity).toBe('sandbox');
  });
});
