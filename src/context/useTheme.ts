import { useContext } from 'react';
import { ThemeContext, ThemeContextValue } from './themeContextObject';

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
