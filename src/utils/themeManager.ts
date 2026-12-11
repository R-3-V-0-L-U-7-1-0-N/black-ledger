export type UiTheme = 'classic' | 'neon';

export const THEME_STORAGE_KEY = 'black_ledger_theme_v1';
const LEGACY_THEME_STORAGE_KEY = 'black_ledger_theme';
const NEON_FONTS_LINK_ID = 'bl-neon-synthwave-fonts';
const NEON_FONTS_HREF =
  'https://fonts.googleapis.com/css2?family=Cairo:wght@600;700;800;900&family=Orbitron:wght@600;700;800;900&family=Rajdhani:wght@500;600;700&family=Share+Tech+Mono&display=swap';

export const NEON_THEME_PALETTE = {
  void: '#080012',
  voidDeep: '#05000b',
  glass: 'rgba(18, 0, 34, 0.72)',
  magenta: '#ff00e5',
  purple: '#9d00ff',
  crimson: '#ff003c',
  cyan: '#00f0ff',
  acid: '#00ff9d',
} as const;

export function readSavedTheme(): UiTheme {
  if (typeof localStorage === 'undefined') return 'classic';
  try {
    const raw =
      localStorage.getItem(THEME_STORAGE_KEY) ||
      localStorage.getItem(LEGACY_THEME_STORAGE_KEY);
    return raw === 'neon' ? 'neon' : 'classic';
  } catch {
    return 'classic';
  }
}

export function writeSavedTheme(theme: UiTheme): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
    localStorage.setItem(LEGACY_THEME_STORAGE_KEY, theme);
  } catch {
    // ignore storage restriction
  }
}

export function toggleUiTheme(current: UiTheme): UiTheme {
  return current === 'neon' ? 'classic' : 'neon';
}

export function ensureNeonFontsLoaded(): void {
  if (typeof document === 'undefined' || !document.head) return;
  if (document.getElementById(NEON_FONTS_LINK_ID)) return;
  const link = document.createElement('link');
  link.id = NEON_FONTS_LINK_ID;
  link.rel = 'stylesheet';
  link.href = NEON_FONTS_HREF;
  document.head.appendChild(link);
}

/**
 * Applies active theme strictly via data-theme on <html> & <body> so every portaled modal,
 * bottom sheet, toast stack, and layout root transforms atomically while leaving Classic untouched.
 */
export function applyUiTheme(theme: UiTheme): void {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-theme', theme);
  if (document.body) {
    document.body.setAttribute('data-theme', theme);
  }
  if (theme === 'neon') {
    ensureNeonFontsLoaded();
  }
}
