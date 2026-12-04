import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockState = {
  native: false,
  platform: 'web',
  statusStyle: '',
  statusColor: '',
  overlayFlag: true,
  splashHidden: false,
  backCb: null as ((ev: { canGoBack: boolean }) => void) | null,
  exited: 0,
  listenerRemoved: 0,
  writes: [] as { path: string; directory: string }[],
  sharedFiles: [] as string[],
  sharedUrl: '',
  shareShouldCancel: false,
  shareShouldFail: false,
  cacheWriteShouldFail: false,
  documentsWriteShouldFail: false,
  externalWriteShouldFail: false,
};

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => mockState.native,
    getPlatform: () => mockState.platform,
  },
}));

vi.mock('@capacitor/app', () => ({
  App: {
    addListener: async (_ev: string, cb: (ev: { canGoBack: boolean }) => void) => {
      mockState.backCb = cb;
      return {
        remove: async () => {
          mockState.listenerRemoved += 1;
        },
      };
    },
    exitApp: async () => {
      mockState.exited += 1;
    },
  },
}));

vi.mock('@capacitor/status-bar', () => ({
  Style: { Dark: 'DARK', Light: 'LIGHT', Default: 'DEFAULT' },
  StatusBar: {
    setStyle: async ({ style }: { style: string }) => {
      mockState.statusStyle = style;
    },
    setBackgroundColor: async ({ color }: { color: string }) => {
      mockState.statusColor = color;
    },
    setOverlaysWebView: async ({ overlay }: { overlay: boolean }) => {
      mockState.overlayFlag = overlay;
    },
  },
}));

vi.mock('@capacitor/splash-screen', () => ({
  SplashScreen: {
    hide: async () => {
      mockState.splashHidden = true;
    },
  },
}));

vi.mock('@capacitor/filesystem', () => ({
  Directory: { Cache: 'CACHE', Documents: 'DOCUMENTS', External: 'EXTERNAL' },
  Encoding: { UTF8: 'utf8' },
  Filesystem: {
    writeFile: async ({ path, directory }: { path: string; directory: string }) => {
      if (directory === 'CACHE' && mockState.cacheWriteShouldFail) {
        throw new Error('Cache FS unavailable');
      }
      if (directory === 'DOCUMENTS' && mockState.documentsWriteShouldFail) {
        throw new Error('Documents FS unavailable');
      }
      if (directory === 'EXTERNAL' && mockState.externalWriteShouldFail) {
        throw new Error('External FS unavailable');
      }
      mockState.writes.push({ path, directory });
      return { uri: `file:///${directory.toLowerCase()}/${path}` };
    },
    getUri: async ({ path, directory }: { path: string; directory: string }) => ({
      uri: `file:///${directory.toLowerCase()}/${path}`,
    }),
  },
}));

vi.mock('@capacitor/share', () => ({
  Share: {
    share: async ({ files, url }: { files?: string[]; url?: string }) => {
      if (mockState.shareShouldCancel) throw new Error('Share canceled');
      if (mockState.shareShouldFail) throw new Error('Share provider failed');
      mockState.sharedFiles = files || [];
      mockState.sharedUrl = url || '';
      return {};
    },
  },
}));

vi.mock('@capacitor/haptics', () => ({
  ImpactStyle: { Light: 'LIGHT', Medium: 'MEDIUM', Heavy: 'HEAVY' },
  Haptics: {
    impact: async () => {},
  },
}));

import {
  dispatchNestedBackEvent,
  exportSaveFileSmart,
  getRuntimePlatform,
  initNativeChrome,
  isNativeAndroid,
  isNativeApp,
  registerNativeBackHandler,
  subscribeNestedBack,
} from '../../utils/nativeBridge';
import {
  DEFAULT_LOCAL_SERVER_URL,
  DEFAULT_PRODUCTION_SERVER_URL,
  resolveServerUrl,
} from '../../utils/serverConfig';

const origWindowDesc = Object.getOwnPropertyDescriptor(globalThis, 'window');
const origNavigatorDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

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
}

function installMockNavigator(nav: Record<string, unknown>) {
  Object.defineProperty(globalThis, 'navigator', {
    value: nav,
    configurable: true,
    writable: true,
  });
}

beforeEach(() => {
  mockState.native = false;
  mockState.platform = 'web';
  mockState.statusStyle = '';
  mockState.statusColor = '';
  mockState.overlayFlag = true;
  mockState.splashHidden = false;
  mockState.backCb = null;
  mockState.exited = 0;
  mockState.listenerRemoved = 0;
  mockState.writes = [];
  mockState.sharedFiles = [];
  mockState.sharedUrl = '';
  mockState.shareShouldCancel = false;
  mockState.shareShouldFail = false;
  mockState.cacheWriteShouldFail = false;
  mockState.documentsWriteShouldFail = false;
  mockState.externalWriteShouldFail = false;
});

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

describe('Android / Capacitor Phase 2 Official Plugins & Real File Export Suite', () => {
  it('detects standard web runtime safely', () => {
    expect(getRuntimePlatform()).toBe('web');
    expect(isNativeApp()).toBe(false);
    expect(isNativeAndroid()).toBe(false);
  });

  it('detects native Android Capacitor runtime & configures obsidian dark chrome', async () => {
    mockState.native = true;
    mockState.platform = 'android';

    expect(getRuntimePlatform()).toBe('android');
    expect(isNativeApp()).toBe(true);
    expect(isNativeAndroid()).toBe(true);

    await initNativeChrome();
    expect(mockState.statusStyle).toBe('DARK');
    expect(mockState.statusColor).toBe('#09090b');
    expect(mockState.overlayFlag).toBe(false);
    expect(mockState.splashHidden).toBe(true);
  });

  it('routes Hardware Back Button cleanly: consumes when handled, exits only when unconsumed', async () => {
    mockState.native = true;
    mockState.platform = 'android';

    let shouldConsume = true;
    const unsub = registerNativeBackHandler(() => shouldConsume);
    await Promise.resolve();
    expect(mockState.backCb).not.toBeNull();

    mockState.backCb!({ canGoBack: false });
    expect(mockState.exited).toBe(0);

    shouldConsume = false;
    mockState.backCb!({ canGoBack: false });
    expect(mockState.exited).toBe(1);

    unsub();
    await Promise.resolve();
    expect(mockState.listenerRemoved).toBe(1);
  });

  it('intercepts nested modals via dispatchNestedBackEvent & subscribeNestedBack', () => {
    installMockWindow();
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

  it('exports real .blsave.json files via Share.share({ files }) & handles cancel cleanly', async () => {
    mockState.native = true;
    mockState.platform = 'android';

    const okRes = await exportSaveFileSmart(
      'BlackLedger_D10.blsave.json',
      '{"magic":"BLACK_LEDGER_SAVE"}',
      'Black Ledger Save'
    );
    expect(okRes.ok).toBe(true);
    expect(okRes.method).toBe('native_share');
    expect(mockState.sharedFiles).toEqual(['file:///cache/BlackLedger_D10.blsave.json']);

    mockState.shareShouldCancel = true;
    const cancelRes = await exportSaveFileSmart(
      'BlackLedger_D10.blsave.json',
      '{"magic":"BLACK_LEDGER_SAVE"}',
      'Black Ledger Save'
    );
    expect(cancelRes.ok).toBe(false);
    expect(cancelRes.method).toBe('cancelled');
  });

  it('saves directly to Documents/BlackLedger/ when Share Sheet fails instead of falling back to clipboard', async () => {
    mockState.native = true;
    mockState.platform = 'android';
    mockState.shareShouldFail = true;

    const res = await exportSaveFileSmart(
      'BlackLedger_D42.blsave.json',
      '{"day":42}',
      'Black Ledger Save'
    );
    expect(res.ok).toBe(true);
    expect(res.method).toBe('native_file');
    expect(res.savedPath).toBe('Documents/BlackLedger/BlackLedger_D42.blsave.json');
    expect(
      mockState.writes.some(
        (w) => w.directory === 'DOCUMENTS' && w.path === 'BlackLedger/BlackLedger_D42.blsave.json'
      )
    ).toBe(true);
  });

  it('falls back to clipboard with diagnostic detail only when all native file layers fail', async () => {
    let copied = '';
    mockState.native = true;
    mockState.platform = 'android';
    mockState.cacheWriteShouldFail = true;
    mockState.documentsWriteShouldFail = true;
    mockState.externalWriteShouldFail = true;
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
    expect(res.detail).toContain('Cache FS unavailable');
    expect(copied).toBe('{"day":42}');
  });

  it('resolves multiplayer server URL safely for Android native APKs vs local dev vs env override', () => {
    expect(resolveServerUrl('https://custom.example.com/', true)).toBe(
      'https://custom.example.com'
    );
    expect(resolveServerUrl(undefined, true)).toBe(DEFAULT_PRODUCTION_SERVER_URL);
    expect(DEFAULT_PRODUCTION_SERVER_URL).toBe('https://black-ledger-j25b.onrender.com');
    expect(resolveServerUrl(undefined, false)).toBe(DEFAULT_LOCAL_SERVER_URL);
    expect(resolveServerUrl('   ', true)).toBe('https://black-ledger-j25b.onrender.com');
  });
});
