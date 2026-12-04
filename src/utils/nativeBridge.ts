/**
 * Black Ledger — Native Android / Capacitor Bridge (Phase 2.1: Real File Export Fix)
 *
 * Imports and invokes the official Capacitor plugins so Capacitor registers every
 * native Android plugin (`App`, `StatusBar`, `SplashScreen`, `Filesystem`, `Share`,
 * `Haptics`) cleanly inside the APK WebView, while keeping standard web browsers
 * and Vitest unit tests 100% safe and crash-free.
 */

import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { App } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { Haptics, ImpactStyle } from '@capacitor/haptics';

export type RuntimePlatform = 'android' | 'ios' | 'web';

export type SaveExportMethod =
  | 'native_share'
  | 'native_file'
  | 'web_share'
  | 'browser_download'
  | 'clipboard'
  | 'cancelled'
  | 'error';

export interface SaveExportResult {
  ok: boolean;
  method: SaveExportMethod;
  savedPath?: string;
  detail?: string;
}

export const ANDROID_BACK_EVENT = 'bl:android-back';

export function getRuntimePlatform(): RuntimePlatform {
  try {
    const raw = Capacitor.getPlatform();
    if (raw === 'android') return 'android';
    if (raw === 'ios') return 'ios';
    return 'web';
  } catch {
    return 'web';
  }
}

export function isNativeApp(): boolean {
  try {
    return Boolean(Capacitor.isNativePlatform());
  } catch {
    return false;
  }
}

export function isNativeAndroid(): boolean {
  return isNativeApp() && getRuntimePlatform() === 'android';
}

/**
 * Configures native StatusBar (#09090b dark theme) and fades out the native SplashScreen
 * once the React root has mounted. Safe no-op on standard web browsers.
 */
export async function initNativeChrome(): Promise<void> {
  if (!isNativeApp()) return;
  try {
    await StatusBar.setStyle({ style: Style.Dark });
    if (isNativeAndroid()) {
      await StatusBar.setBackgroundColor({ color: '#09090b' });
      await StatusBar.setOverlaysWebView({ overlay: false });
    }
  } catch {
    // Non-fatal if StatusBar plugin is unavailable on a specific device
  }
  try {
    await SplashScreen.hide({ fadeOutDuration: 220 });
  } catch {
    // Non-fatal
  }
}

/**
 * Triggers a light native haptic impact when running on Android/iOS.
 */
export function triggerNativeHaptic(style: 'LIGHT' | 'MEDIUM' | 'HEAVY' = 'LIGHT'): void {
  if (!isNativeApp()) return;
  const impactStyle =
    style === 'HEAVY'
      ? ImpactStyle.Heavy
      : style === 'MEDIUM'
      ? ImpactStyle.Medium
      : ImpactStyle.Light;
  try {
    void Haptics.impact({ style: impactStyle }).catch(() => {});
  } catch {
    // Ignore when Haptics is unavailable
  }
}

/**
 * Dispatches a cancelable DOM event so deeply nested modals (e.g. TopBar menu,
 * Debt modal, Bank Transfer modal) can intercept Android Hardware Back before
 * App-level handlers run.
 */
// LIFO stack ensures the topmost (most recently opened) nested modal always closes first on Back
const nestedBackStack: Array<() => void> = [];

export function dispatchNestedBackEvent(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  if (nestedBackStack.length > 0) {
    const top = nestedBackStack[nestedBackStack.length - 1];
    top();
    return true;
  }
  if (typeof CustomEvent === 'undefined') {
    return false;
  }
  const ev = new CustomEvent(ANDROID_BACK_EVENT, { cancelable: true });
  window.dispatchEvent(ev);
  return ev.defaultPrevented;
}

/**
 * Subscribes a nested modal/drawer to the Android Hardware Back event while open (LIFO order).
 */
export function subscribeNestedBack(onClose: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  nestedBackStack.push(onClose);
  return () => {
    const idx = nestedBackStack.lastIndexOf(onClose);
    if (idx >= 0) nestedBackStack.splice(idx, 1);
  };
}

/**
 * Registers the root Android Hardware Back Button handler inside Capacitor.
 * If `handler()` returns `true`, the Back press was consumed (modal closed, tab changed,
 * or exit confirmation shown). If `handler()` returns `false`, exits the Android app cleanly.
 */
export function registerNativeBackHandler(handler: () => boolean): () => void {
  if (!isNativeApp()) {
    return () => {};
  }

  let disposed = false;
  let activeHandle: PluginListenerHandle | null = null;

  void App.addListener('backButton', () => {
    const consumed = handler();
    if (!consumed) {
      void App.exitApp();
    }
  })
    .then((handle) => {
      if (disposed) {
        void handle.remove();
      } else {
        activeHandle = handle;
      }
    })
    .catch(() => {
      // Ignore listener registration errors on non-native environments
    });

  return () => {
    disposed = true;
    if (activeHandle) {
      void activeHandle.remove().catch(() => {});
      activeHandle = null;
    }
  };
}

function isCancelError(err: unknown): boolean {
  const msg =
    err instanceof Error
      ? err.message.toLowerCase()
      : String(err ?? '').toLowerCase();
  return (
    msg.includes('cancel') ||
    msg.includes('abort') ||
    msg.includes('dismiss')
  );
}

function extractErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  const s = String(err ?? '').trim();
  return s || 'Unknown error';
}

/**
 * Exports a real `.blsave.json` save file across all platforms:
 * 1. Native Capacitor (Android/iOS): writes to Cache (`recursive: true`) + opens OS Share Sheet
 *    using `files: [uri]` (real file attachment, with `url` fallback).
 * 2. Native Device Storage fallback: writes the actual file directly to `Documents/BlackLedger/`
 *    (or app External storage) so the player still gets a real `.blsave.json` file.
 * 3. Web Share API with File support (when running in WebView without Share plugin).
 * 4. Standard Web browsers: Blob `<a download>`.
 * 5. Last-resort fallback: copies raw JSON to clipboard (with diagnostic detail).
 */
export async function exportSaveFileSmart(
  filename: string,
  content: string,
  title: string
): Promise<SaveExportResult> {
  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
  let lastNativeError: string | undefined;

  if (isNativeApp()) {
    // 1. Write to Cache and open Native Share Sheet with real file attachment (`files: [uri]`)
    try {
      const written = await Filesystem.writeFile({
        path: safeName,
        data: content,
        directory: Directory.Cache,
        encoding: Encoding.UTF8,
        recursive: true,
      });

      let fileUri = written.uri;
      if (!fileUri && typeof Filesystem.getUri === 'function') {
        const resolved = await Filesystem.getUri({
          path: safeName,
          directory: Directory.Cache,
        });
        fileUri = resolved.uri;
      }

      if (fileUri) {
        try {
          await Share.share({
            title,
            files: [fileUri],
            dialogTitle: title,
          });
          return { ok: true, method: 'native_share', savedPath: safeName };
        } catch (shareFilesErr) {
          if (isCancelError(shareFilesErr)) {
            return { ok: false, method: 'cancelled' };
          }
          // Secondary Share attempt using `url` for older Android share handlers
          try {
            await Share.share({
              title,
              url: fileUri,
              dialogTitle: title,
            });
            return { ok: true, method: 'native_share', savedPath: safeName };
          } catch (shareUrlErr) {
            if (isCancelError(shareUrlErr)) {
              return { ok: false, method: 'cancelled' };
            }
            lastNativeError = extractErrorMessage(shareUrlErr);
          }
        }
      }
    } catch (fsErr) {
      if (isCancelError(fsErr)) {
        return { ok: false, method: 'cancelled' };
      }
      lastNativeError = extractErrorMessage(fsErr);
    }

    // 2. Direct Real File Save to Documents/BlackLedger/ (or External) BEFORE clipboard
    try {
      const relPath = `BlackLedger/${safeName}`;
      await Filesystem.writeFile({
        path: relPath,
        data: content,
        directory: Directory.Documents,
        encoding: Encoding.UTF8,
        recursive: true,
      });
      return {
        ok: true,
        method: 'native_file',
        savedPath: `Documents/${relPath}`,
      };
    } catch (docErr) {
      lastNativeError = lastNativeError || extractErrorMessage(docErr);
      try {
        const relPath = `BlackLedger/${safeName}`;
        await Filesystem.writeFile({
          path: relPath,
          data: content,
          directory: Directory.External,
          encoding: Encoding.UTF8,
          recursive: true,
        });
        return {
          ok: true,
          method: 'native_file',
          savedPath: `Android/data/com.revolution.blackledger/files/${relPath}`,
        };
      } catch (extErr) {
        lastNativeError = lastNativeError || extractErrorMessage(extErr);
      }
    }
  }

  // 3. Web Share API with File support (fallback inside native WebView)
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
        return { ok: true, method: 'web_share', savedPath: safeName };
      }
    } catch (err) {
      if (isCancelError(err) || (err instanceof Error && err.name === 'AbortError')) {
        return { ok: false, method: 'cancelled' };
      }
    }
  }

  // 4. Standard Web Browser Blob Download (Desktop & Mobile browsers)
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
      return { ok: true, method: 'browser_download', savedPath: safeName };
    } catch {
      // Fall through to clipboard
    }
  }

  // 5. Last-resort Clipboard copy so player never loses their save export
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(content);
      return { ok: true, method: 'clipboard', detail: lastNativeError };
    } catch {
      return { ok: false, method: 'error', detail: lastNativeError };
    }
  }

  return { ok: false, method: 'error', detail: lastNativeError };
}

/**
 * Registers the offline PWA Service Worker strictly on production Web HTTPS.
 * Intentionally skipped inside Capacitor WebView (where assets are already local
 * inside the APK) and during local dev server runs.
 */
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

  const doRegister = () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Silent fail: app remains fully functional online
    });
  };
  if (typeof document !== 'undefined' && document.readyState === 'complete') {
    doRegister();
  } else {
    window.addEventListener('load', doRegister, { once: true });
  }
}
