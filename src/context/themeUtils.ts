export type GameTheme = 'classic' | 'neon';

export const THEME_STORAGE_KEY = 'black_ledger_theme_v1';

export function readStoredTheme(): GameTheme {
  if (typeof window === 'undefined') return 'classic';
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'neon' || raw === 'classic') return raw;
  } catch {
    // Ignore storage restriction in private mode / test runners
  }
  return 'classic';
}

export function applyThemeToDom(theme: GameTheme): void {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-theme', theme);
  if (document.body) {
    document.body.setAttribute('data-theme', theme);
  }
  const themeColorMeta = document.querySelector('meta[name="theme-color"]');
  if (themeColorMeta) {
    themeColorMeta.setAttribute('content', theme === 'neon' ? '#07050d' : '#09090b');
  }
}

export function persistTheme(theme: GameTheme): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Safe fallback
  }
}
