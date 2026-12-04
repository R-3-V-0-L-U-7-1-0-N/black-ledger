import { afterEach, describe, expect, it } from 'vitest';
import {
  dispatchNestedBackEvent,
  subscribeNestedBack,
} from '../../utils/nativeBridge';
import { hydrateSavedState } from '../../utils/saveManager';
import { createInitialState } from '../turnProcessor';
import { computeEmpireAnalytics } from '../ledgerAnalytics';

const origWindowDesc = Object.getOwnPropertyDescriptor(globalThis, 'window');

function installMockWindow() {
  const listeners = new Map<string, Set<(e: Event) => void>>();
  const mockWin = {
    addEventListener(type: string, fn: (e: Event) => void) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(fn);
    },
    removeEventListener(type: string, fn: (e: Event) => void) {
      listeners.get(type)?.delete(fn);
    },
    dispatchEvent(ev: Event) {
      const set = listeners.get(ev.type);
      if (set) {
        for (const fn of set) fn(ev);
      }
      return !ev.defaultPrevented;
    },
  };
  Object.defineProperty(globalThis, 'window', {
    value: mockWin,
    configurable: true,
    writable: true,
  });
  return mockWin;
}

afterEach(() => {
  if (origWindowDesc) {
    Object.defineProperty(globalThis, 'window', origWindowDesc);
  } else {
    delete (globalThis as Record<string, unknown>).window;
  }
});

describe('Audit Batch 3 — Android Nested Back, Save Hydration & Online Analytics', () => {
  it('consumes nested back events via subscribeNestedBack & returns false when unsubscribed', () => {
    installMockWindow();
    const calls: string[] = [];
    const unsub = subscribeNestedBack(() => calls.push('closed'));

    expect(dispatchNestedBackEvent()).toBe(true);
    expect(calls).toEqual(['closed']);

    unsub();
    expect(dispatchNestedBackEvent()).toBe(false);
    expect(calls).toEqual(['closed']);
  });

  it('preserves bankDepositedToday, raidImmunityUntilDay, and lastOffshoreInterestDay through hydrateSavedState', () => {
    const base = createInitialState('90d', 6301, 'medium');
    const custom = {
      ...base,
      bankDepositedToday: 22_000,
      raidImmunityUntilDay: 14,
      bank: {
        ...base.bank,
        offshoreUnlocked: true,
        offshore: 50_000,
        lastOffshoreInterestDay: 30,
      },
    };
    const hydrated = hydrateSavedState(custom);
    expect(hydrated).not.toBeNull();
    expect(hydrated!.bankDepositedToday).toBe(22_000);
    expect(hydrated!.raidImmunityUntilDay).toBe(14);
    expect(hydrated!.bank.lastOffshoreInterestDay).toBe(30);
  });

  it('computes online Empire Analytics with explicit myActorId cleanly', () => {
    const base = createInitialState('90d', 6302, 'medium');
    const analytics = computeEmpireAnalytics(base, 'pl-online-42');
    expect(analytics.burn.dailyFixedUpkeep).toBeGreaterThanOrEqual(0);
    expect(analytics.dayDossiers.length).toBeGreaterThanOrEqual(1);
  });
});
