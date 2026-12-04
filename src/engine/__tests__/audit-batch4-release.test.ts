import { afterEach, describe, expect, it } from 'vitest';
import {
  dispatchNestedBackEvent,
  registerPwaServiceWorker,
  subscribeNestedBack,
} from '../../utils/nativeBridge';

const origWindowDesc = Object.getOwnPropertyDescriptor(globalThis, 'window');
const origNavigatorDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
const origDocumentDesc = Object.getOwnPropertyDescriptor(globalThis, 'document');

function restoreGlobals() {
  if (origWindowDesc) {
    Object.defineProperty(globalThis, 'window', origWindowDesc);
  } else {
    delete (globalThis as Record<string, unknown>).window;
  }
  if (origNavigatorDesc) {
    Object.defineProperty(globalThis, 'navigator', origNavigatorDesc);
  } else {
    delete (globalThis as Record<string, unknown>).navigator;
  }
  if (origDocumentDesc) {
    Object.defineProperty(globalThis, 'document', origDocumentDesc);
  } else {
    delete (globalThis as Record<string, unknown>).document;
  }
}

function installMockBrowser(protocol: string, hostname: string, readyState: string) {
  const listeners = new Map<string, Set<(e: Event) => void>>();
  const registeredUrls: string[] = [];

  const mockWin = {
    location: { protocol, hostname },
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
  Object.defineProperty(globalThis, 'navigator', {
    value: {
      serviceWorker: {
        register: async (url: string) => {
          registeredUrls.push(url);
          return {};
        },
      },
    },
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'document', {
    value: { readyState },
    configurable: true,
    writable: true,
  });

  return { mockWin, listeners, registeredUrls };
}

afterEach(() => {
  restoreGlobals();
});

describe('Audit Batch 4 — LIFO Nested Back Stack & Safe PWA Registration', () => {
  it('closes deeply nested modals in strict LIFO order and returns false when stack is empty', () => {
    installMockBrowser('https:', 'black-ledger.vercel.app', 'complete');
    const order: string[] = [];

    const unsubA = subscribeNestedBack(() => order.push('modal-A'));
    const unsubB = subscribeNestedBack(() => order.push('modal-B'));

    expect(dispatchNestedBackEvent()).toBe(true);
    expect(order).toEqual(['modal-B']);
    unsubB();

    expect(dispatchNestedBackEvent()).toBe(true);
    expect(order).toEqual(['modal-B', 'modal-A']);
    unsubA();

    expect(dispatchNestedBackEvent()).toBe(false);
  });

  it('registers /sw.js immediately when document is already complete on HTTPS production and skips localhost', () => {
    const prod = installMockBrowser('https:', 'black-ledger.vercel.app', 'complete');
    registerPwaServiceWorker();
    expect(prod.registeredUrls).toEqual(['/sw.js']);

    const local = installMockBrowser('https:', 'localhost', 'complete');
    registerPwaServiceWorker();
    expect(local.registeredUrls).toEqual([]);

    const loading = installMockBrowser('https:', 'black-ledger.vercel.app', 'loading');
    registerPwaServiceWorker();
    expect(loading.registeredUrls).toEqual([]);
    const loadHandlers = loading.listeners.get('load');
    expect(loadHandlers?.size).toBe(1);
    for (const fn of loadHandlers || []) fn(new Event('load'));
    expect(loading.registeredUrls).toEqual(['/sw.js']);
  });
});
