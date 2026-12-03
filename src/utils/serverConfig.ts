import { isNativeApp } from './nativeBridge';

export const DEFAULT_PRODUCTION_SERVER_URL = 'https://black-ledger-j25b.onrender.com';
export const DEFAULT_LOCAL_SERVER_URL = 'http://localhost:3001';

/**
 * Pure resolver for the Socket.IO / REST multiplayer backend URL:
 * 1. Explicit `VITE_SERVER_URL` always wins (Vercel, `.env.android`, or custom `.env`).
 * 2. Inside a native Capacitor Android/iOS APK, defaults safely to the HTTPS Render backend
 *    so a native build can never accidentally point at unreachable `http://localhost:3001`.
 * 3. On local web dev without `VITE_SERVER_URL`, defaults to `http://localhost:3001`.
 */
export function resolveServerUrl(
  envUrl: string | undefined,
  nativeRuntime: boolean
): string {
  const trimmed = (envUrl || '').trim().replace(/\/+$/, '');
  if (trimmed.length > 0) return trimmed;
  return nativeRuntime ? DEFAULT_PRODUCTION_SERVER_URL : DEFAULT_LOCAL_SERVER_URL;
}

export function getServerUrl(): string {
  const envUrl =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env.VITE_SERVER_URL as string | undefined)
      : undefined;
  return resolveServerUrl(envUrl, isNativeApp());
}
