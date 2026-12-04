/**
 * Black Ledger — Web & PWA Platform Bridge
 *
 * Pure browser/PWA utility module (Capacitor/Android removed for focused Web development).
 * Preserves nested-modal LIFO Back/Escape stack, smart Web save export, and HTTPS PWA SW registration.
 */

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
  return 'web';
}

export function isNativeApp(): boolean {
  return false;
}

export function isNativeAndroid(): boolean {
  return false;
}

export async function initNativeChrome(): Promise<void> {
  // No-op on Web
}

export function triggerNativeHaptic(_style: 'LIGHT' | 'MEDIUM' | 'HEAVY' = 'LIGHT'): void {
  // No-op on Web
}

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

export function subscribeNestedBack(onClose: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  nestedBackStack.push(onClose);
  return () => {
    const idx = nestedBackStack.lastIndexOf(onClose);
    if (idx >= 0) nestedBackStack.splice(idx, 1);
  };
}

export function registerNativeBackHandler(_handler: () => boolean): () => void {
  return () => {};
}

export async function exportSaveFileSmart(
  filename: string,
  content: string,
  shareTitle: string = 'Black Ledger Save Backup'
): Promise<SaveExportResult> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { ok: false, method: 'error', detail: 'DOM unavailable' };
  }

  try {
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { ok: true, method: 'browser_download', savedPath: filename };
  } catch {
    // Fall through
  }

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      await navigator.share({ title: shareTitle, text: content });
      return { ok: true, method: 'web_share' };
    }
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'AbortError') {
      return { ok: false, method: 'cancelled' };
    }
  }

  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(content);
      return { ok: true, method: 'clipboard' };
    }
  } catch {
    // Fall through
  }

  return { ok: false, method: 'error', detail: 'Export failed on web runtime' };
}

export function registerPwaServiceWorker(): void {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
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
      // Silent fail
    });
  };
  if (typeof document !== 'undefined' && document.readyState === 'complete') {
    doRegister();
  } else {
    window.addEventListener('load', doRegister, { once: true });
  }
}
