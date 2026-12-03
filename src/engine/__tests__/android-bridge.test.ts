import { afterEach, describe, expect, it } from 'vitest';
import {
  CapacitorGlobal,
  dispatchNestedBackEvent,
  exportSaveFileSmart,
  getRuntimePlatform,
  initNativeChrome,
  isNativeAndroid,
  isNativeApp,
  registerNativeBackHandler,
  subscribeNestedBack,
} from '../../utils/nativeBridge';

const origWindowDesc = Object.getOwnPropertyDescriptor(globalThis, 'window');
const origNavigatorDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

function installMockWindow(capacitor?: CapacitorGlobal) {
  const listeners = new Map<string, Set<(e: Event) => void>>();
  const mockWin = {
    Capacitor: capacitor,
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

function installMockNavigator(nav: Record<string, unknown>) {
  Object.defineProperty(globalThis, 'navigator', {
    value: nav,
    configurable: true,
    writable: true,
  });
}

afterEach(() => {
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
});

describe('Android / Capacitor Phase 1 Readiness & Native Bridge Suite', () => {
  it('detects standard web runtime safely when window.Capacitor is absent', () => {
    installMockWindow(undefined);
    expect(getRuntimePlatform()).toBe('web');
    expect(isNativeApp()).toBe(false);
    expect(isNativeAndroid()).toBe(false);
  });

  it('detects native Android Capacitor runtime & initializes dark chrome cleanly', async () => {
    let statusStyle = '';
    let statusColor = '';
    let overlayFlag = true;
    let splashHidden = false;

    installMockWindow({
      isNativePlatform: () => true,
      getPlatform: () => 'android',
      Plugins: {
        StatusBar: {
          setStyle: async ({ style }) => {
            statusStyle = style;
          },
          setBackgroundColor: async ({ color }) => {
            statusColor = color;
          },
          setOverlaysWebView: async ({ overlay }) => {
            overlayFlag = overlay;
          },
        },
        SplashScreen: {
          hide: async () => {
            splashHidden = true;
          },
        },
      },
    });

    expect(getRuntimePlatform()).toBe('android');
    expect(isNativeApp()).toBe(true);
    expect(isNativeAndroid()).toBe(true);

    await initNativeChrome();
    expect(statusStyle).toBe('DARK');
    expect(statusColor).toBe('#09090b');
    expect(overlayFlag).toBe(false);
    expect(splashHidden).toBe(true);
  });

  it('routes Hardware Back Button cleanly: consumes when handled, exits only when unconsumed', () => {
    let backCallback: ((ev: { canGoBack: boolean }) => void) | null = null;
    let exited = 0;
    let removed = 0;

    installMockWindow({
      isNativePlatform: () => true,
      getPlatform: () => 'android',
      Plugins: {
        App: {
          addListener: (_ev, cb) => {
            backCallback = cb;
            return {
              remove: () => {
                removed += 1;
              },
            };
          },
          exitApp: () => {
            exited += 1;
          },
        },
      },
    });

    let shouldConsume = true;
    const unsub = registerNativeBackHandler(() => shouldConsume);
    expect(backCallback).not.toBeNull();

    // First press consumed -> must NOT exit app
    backCallback!({ canGoBack: false });
    expect(exited).toBe(0);

    // Second press unconsumed -> exits app cleanly
    shouldConsume = false;
    backCallback!({ canGoBack: false });
    expect(exited).toBe(1);

    unsub();
    expect(removed).toBe(1);
  });

  it('intercepts nested modals via dispatchNestedBackEvent & subscribeNestedBack', () => {
    installMockWindow(undefined);
    let closedCount = 0;
    const unsub = subscribeNestedBack(() => {
      closedCount += 1;
    });

    expect(dispatchNestedBackEvent()).toBe(true);
    expect(closedCount).toBe(1);

    unsub();
    expect(dispatchNestedBackEvent()).toBe(false);
    expect(closedCount).toBe(1);
  });

  it('exports .blsave files via native Capacitor Filesystem + Share on Android & handles cancel', async () => {
    let wrotePath = '';
    let sharedUri = '';
    let shouldCancel = false;

    installMockWindow({
      isNativePlatform: () => true,
      getPlatform: () => 'android',
      Plugins: {
        Filesystem: {
          writeFile: async ({ path }) => {
            wrotePath = path;
            return { uri: `file:///cache/${path}` };
          },
        },
        Share: {
          share: async ({ url }) => {
            if (shouldCancel) throw new Error('Share canceled');
            sharedUri = url || '';
          },
        },
      },
    });

    const okRes = await exportSaveFileSmart(
      'BlackLedger_D10.blsave.json',
      '{"magic":"BLACK_LEDGER_SAVE"}',
      'Black Ledger Save'
    );
    expect(okRes.ok).toBe(true);
    expect(okRes.method).toBe('native_share');
    expect(wrotePath).toBe('BlackLedger_D10.blsave.json');
    expect(sharedUri).toBe('file:///cache/BlackLedger_D10.blsave.json');

    shouldCancel = true;
    const cancelRes = await exportSaveFileSmart(
      'BlackLedger_D10.blsave.json',
      '{"magic":"BLACK_LEDGER_SAVE"}',
      'Black Ledger Save'
    );
    expect(cancelRes.ok).toBe(false);
    expect(cancelRes.method).toBe('cancelled');
  });

  it('falls back cleanly to clipboard when native plugins and browser DOM download are unavailable', async () => {
    let copied = '';
    installMockWindow({
      isNativePlatform: () => true,
      getPlatform: () => 'android',
      Plugins: {},
    });
    installMockNavigator({
      clipboard: {
        writeText: async (text: string) => {
          copied = text;
        },
      },
    });

    const res = await exportSaveFileSmart(
      'BlackLedger_Backup.blsave.json',
      '{"day":42}',
      'Backup'
    );
    expect(res.ok).toBe(true);
    expect(res.method).toBe('clipboard');
    expect(copied).toBe('{"day":42}');
  });
});
