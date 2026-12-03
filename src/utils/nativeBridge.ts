/**
 * Black Ledger — Native Android / Capacitor Bridge (Zero External Compile Dependencies)
 *
 * Safely detects Capacitor WebView runtime via `window.Capacitor` so web builds,
 * desktop browsers, Vitest unit tests, and Android Capacitor APKs share one clean
 * codebase with zero broken WebView APIs.
 */

export type RuntimePlatform = 'android' | 'ios' | 'web';

export type SaveExportMethod =
  | 'native_share'
  | 'web_share'
  | 'browser_download'
  | 'clipboard'
  | 'cancelled'
  | 'error';

export interface SaveExportResult {
  ok: boolean;
  method: SaveExportMethod;
}

interface CapacitorPluginHandle {
  remove: () => Promise<void> | void;
}

interface CapacitorAppPlugin {
  addListener?: (
    eventName: 'backButton',
    listenerFunc: (event: { canGoBack: boolean }) => void
  ) => Promise<CapacitorPluginHandle> | CapacitorPluginHandle;
  exitApp?: () => Promise<void> | void;
}

interface CapacitorStatusBarPlugin {
  setStyle?: (options: { style: 'DARK' | 'LIGHT' | 'DEFAULT' }) => Promise<void>;
  setBackgroundColor?: (options: { color: string }) => Promise<void>;
  setOverlaysWebView?: (options: { overlay: boolean }) => Promise<void>;
}

interface CapacitorSplashScreenPlugin {
  hide?: (options?: { fadeOutDuration?: number }) => Promise<void>;
}

interface CapacitorFilesystemPlugin {
  writeFile?: (options: {
    path: string;
    data: string;
    directory?: string;
    encoding?: string;
  }) => Promise<{ uri: string }>;
}

interface CapacitorSharePlugin {
  share?: (options: {
    title?: string;
    text?: string;
    url?: string;
    dialogTitle?: string;
  }) => Promise<unknown>;
}

interface CapacitorHapticsPlugin {
  impact?: (options: { style: 'LIGHT' | 'MEDIUM' | 'HEAVY' }) => Promise<void>;
}

export interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  Plugins?: {
    App?: CapacitorAppPlugin;
    StatusBar?: CapacitorStatusBarPlugin;
    SplashScreen?: CapacitorSplashScreenPlugin;
    Filesystem?: CapacitorFilesystemPlugin;
    Share?: CapacitorSharePlugin;
    Haptics?: CapacitorHapticsPlugin;
  };
}

export const ANDROID_BACK_EVENT = 'bl:android-back';

function getCapacitor(): CapacitorGlobal | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { Capacitor?: CapacitorGlobal };
  return w.Capacitor ?? null;
}

export function getRuntimePlatform(): RuntimePlatform {
  const cap = getCapacitor();
  if (!cap) return 'web';
  const raw = typeof cap.getPlatform === 'function' ? cap.getPlatform() : 'web';
  if (raw === 'android') return 'android';
  if (raw === 'ios') return 'ios';
  return 'web';
}

export function isNativeApp(): boolean {
  const cap = getCapacitor();
  if (!cap) return false;
  if (typeof cap.isNativePlatform === 'function') {
    return Boolean(cap.isNativePlatform());
  }
  const p = getRuntimePlatform();
  return p === 'android' || p === 'ios';
}

export function isNativeAndroid(): boolean {
  return isNativeApp() && getRuntimePlatform() === 'android';
}

export async function initNativeChrome(): Promise<void> {
  if (!isNativeApp()) return;
  const plugins = getCapacitor()?.Plugins;
  try {
    if (plugins?.StatusBar) {
      await plugins.StatusBar.setStyle?.({ style: 'DARK' });
      if (isNativeAndroid()) {
        await plugins.StatusBar.setBackgroundColor?.({ color: '#09090b' });
        await plugins.StatusBar.setOverlaysWebView?.({ overlay: false });
      }
    }
  } catch {
    // Non-fatal: plugin may not be registered yet
  }
  try {
    await plugins?.SplashScreen?.hide?.({ fadeOutDuration: 220 });
  } catch {
    // Non-fatal
  }
}

export function triggerNativeHaptic(style: 'LIGHT' | 'MEDIUM' | 'HEAVY' = 'LIGHT'): void {
  if (!isNativeApp()) return;
  try {
    void getCapacitor()?.Plugins?.Haptics?.impact?.({ style });
  } catch {
    // Ignore when Haptics plugin is absent
  }
}

export function dispatchNestedBackEvent(): boolean {
  if (typeof window === 'undefined' || typeof CustomEvent === 'undefined') {
    return false;
  }
  const ev = new CustomEvent(ANDROID_BACK_EVENT, { cancelable: true });
  window.dispatchEvent(ev);
  return ev.defaultPrevented;
}

export function subscribeNestedBack(onClose: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const listener = (e: Event) => {
    if (e.defaultPrevented) return;
    e.preventDefault();
    onClose();
  };
  window.addEventListener(ANDROID_BACK_EVENT, listener);
  return () => window.removeEventListener(ANDROID_BACK_EVENT, listener);
}

export function registerNativeBackHandler(handler: () => boolean): () => void {
  const appPlugin = getCapacitor()?.Plugins?.App;
  if (!isNativeApp() || !appPlugin?.addListener) {
    return () => {};
  }

  let disposed = false;
  let activeHandle: CapacitorPluginHandle | null = null;

  const result = appPlugin.addListener('backButton', () => {
    const consumed = handler();
    if (!consumed) {
      void appPlugin.exitApp?.();
    }
  });

  if (result && typeof (result as Promise<CapacitorPluginHandle>).then === 'function') {
    (result as Promise<CapacitorPluginHandle>)
      .then((h) => {
        if (disposed) {
          void h?.remove?.();
        } else {
          activeHandle = h;
        }
      })
      .catch(() => {
        // Ignore listener registration errors
      });
  } else if (result) {
    activeHandle = result as CapacitorPluginHandle;
  }

  return () => {
    disposed = true;
    try {
      void activeHandle?.remove?.();
    } catch {
      // Ignore cleanup errors
    }
  };
}

export async function exportSaveFileSmart(
  filename: string,
  content: string,
  title: string
): Promise<SaveExportResult> {
  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');

  // 1. Native Capacitor Filesystem + Share (Android / iOS APK)
  if (isNativeApp()) {
    const plugins = getCapacitor()?.Plugins;
    if (plugins?.Filesystem?.writeFile && plugins?.Share?.share) {
      try {
        const written = await plugins.Filesystem.writeFile({
          path: safeName,
          data: content,
          directory: 'CACHE',
          encoding: 'utf8',
        });
        await plugins.Share.share({
          title,
          url: written.uri,
          dialogTitle: title,
        });
        return { ok: true, method: 'native_share' };
      } catch (err) {
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        if (msg.includes('cancel') || msg.includes('abort')) {
          return { ok: false, method: 'cancelled' };
        }
      }
    }
  }

  // 2. Web Share API with File support (when running native without Capacitor Share plugin)
  if (
    typeof navigator !== 'undefined' &&
    typeof File !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    isNativeApp()
  ) {
    try {
      const file = new File([content], safeName, { type: 'application/json' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ title, files: [file] });
        return { ok: true, method: 'web_share' };
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return { ok: false, method: 'cancelled' };
      }
    }
  }

  // 3. Standard Web Browser Blob Download (Desktop & Mobile browsers)
  if (
    typeof document !== 'undefined' &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function' &&
    !isNativeApp()
  ) {
    try {
      const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = safeName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      return { ok: true, method: 'browser_download' };
    } catch {
      // Fall through to clipboard
    }
  }

  // 4. Last-resort Clipboard copy so player never loses their save export
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(content);
      return { ok: true, method: 'clipboard' };
    } catch {
      return { ok: false, method: 'error' };
    }
  }

  return { ok: false, method: 'error' };
}

export function registerPwaServiceWorker(): void {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
  if (isNativeApp()) return;
  if (!('serviceWorker' in navigator)) return;
  if (window.location.protocol !== 'https:') return;
  if (
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1'
  ) {
    return;
  }

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Silent fail: app remains fully functional online
    });
  });
}
