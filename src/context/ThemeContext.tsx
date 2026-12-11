import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ThemeContext, ThemeContextValue } from './themeContextObject';
import {
  GameTheme,
  applyThemeToDom,
  persistTheme,
  readStoredTheme,
} from './themeUtils';

export type { GameTheme, ThemeContextValue };

export interface ThemeProviderProps {
  children: React.ReactNode;
  initialTheme?: GameTheme;
  serverTheme?: GameTheme | null;
  onSyncThemeToServer?: (theme: GameTheme) => Promise<void> | void;
}

export const ThemeProvider: React.FC<ThemeProviderProps> = ({
  children,
  initialTheme,
  serverTheme,
  onSyncThemeToServer,
}) => {
  const [storedDefault] = useState<GameTheme>(() => initialTheme ?? readStoredTheme());
  const [userTheme, setUserTheme] = useState<GameTheme | null>(null);

  const theme: GameTheme =
    userTheme ??
    (serverTheme === 'classic' || serverTheme === 'neon' ? serverTheme : storedDefault);

  useEffect(() => {
    applyThemeToDom(theme);
    persistTheme(theme);
  }, [theme]);

  const setTheme = useCallback(
    (next: GameTheme) => {
      setUserTheme(next);
      applyThemeToDom(next);
      persistTheme(next);
      if (onSyncThemeToServer) {
        void Promise.resolve(onSyncThemeToServer(next)).catch(() => {
          // Non-blocking: local preference still persists offline
        });
      }
    },
    [onSyncThemeToServer]
  );

  const toggleTheme = useCallback(() => {
    setTheme(theme === 'classic' ? 'neon' : 'classic');
  }, [theme, setTheme]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      isClassic: theme === 'classic',
      isNeon: theme === 'neon',
      setTheme,
      toggleTheme,
    }),
    [theme, setTheme, toggleTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};
