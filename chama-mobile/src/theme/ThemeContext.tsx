import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Appearance, useColorScheme } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { darkTokens, lightTokens, ThemeTokens } from './tokens';

const STORAGE_KEY = 'app_theme_mode';

export type ThemeMode = 'light' | 'dark' | 'system';
export type ColorScheme = 'light' | 'dark';

export type ThemeContextValue = {
  themeMode: ThemeMode;
  scheme: ColorScheme;
  isDark: boolean;
  colors: ThemeTokens;
  setThemeMode: (mode: ThemeMode) => void;
  toggleTheme: () => void;
};

// Global active scheme tracker for non-hook consumers (like `colors` proxy or `themedSheet` in ui.tsx)
let activeScheme: ColorScheme = Appearance.getColorScheme() === 'dark' ? 'dark' : 'light';

export function getActiveScheme(): ColorScheme {
  return activeScheme;
}

export function setActiveScheme(scheme: ColorScheme) {
  activeScheme = scheme;
}

const defaultContextValue: ThemeContextValue = {
  themeMode: 'system',
  scheme: activeScheme,
  isDark: activeScheme === 'dark',
  colors: activeScheme === 'dark' ? darkTokens : lightTokens,
  setThemeMode: () => {},
  toggleTheme: () => {},
};

export const ThemeContext = createContext<ThemeContextValue>(defaultContextValue);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [themeMode, setThemeModeState] = useState<ThemeMode>('system');

  useEffect(() => {
    SecureStore.getItemAsync(STORAGE_KEY)
      .then((saved) => {
        if (saved === 'light' || saved === 'dark' || saved === 'system') {
          setThemeModeState(saved);
          const resolved: ColorScheme =
            saved === 'system'
              ? Appearance.getColorScheme() === 'dark'
                ? 'dark'
                : 'light'
              : saved;
          setActiveScheme(resolved);
          try {
            Appearance.setColorScheme(saved === 'system' ? 'auto' : saved);
          } catch {}
        }
      })
      .catch(() => {});
  }, []);

  const scheme: ColorScheme = useMemo(() => {
    if (themeMode === 'light') return 'light';
    if (themeMode === 'dark') return 'dark';
    return systemScheme === 'dark' ? 'dark' : 'light';
  }, [themeMode, systemScheme]);

  useEffect(() => {
    setActiveScheme(scheme);
  }, [scheme]);

  const setThemeMode = useCallback((mode: ThemeMode) => {
    setThemeModeState(mode);
    const resolved: ColorScheme =
      mode === 'system'
        ? Appearance.getColorScheme() === 'dark'
          ? 'dark'
          : 'light'
        : mode;
    setActiveScheme(resolved);
    try {
      Appearance.setColorScheme(mode === 'system' ? 'auto' : mode);
    } catch {}
    SecureStore.setItemAsync(STORAGE_KEY, mode).catch(() => {});
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeMode(scheme === 'dark' ? 'light' : 'dark');
  }, [scheme, setThemeMode]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      themeMode,
      scheme,
      isDark: scheme === 'dark',
      colors: scheme === 'dark' ? darkTokens : lightTokens,
      setThemeMode,
      toggleTheme,
    }),
    [themeMode, scheme, setThemeMode, toggleTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  const systemScheme = useColorScheme();
  if (!ctx || ctx.setThemeMode === defaultContextValue.setThemeMode) {
    const scheme: ColorScheme = systemScheme === 'dark' ? 'dark' : 'light';
    return {
      themeMode: 'system',
      scheme,
      isDark: scheme === 'dark',
      colors: scheme === 'dark' ? darkTokens : lightTokens,
      setThemeMode: () => {},
      toggleTheme: () => {},
    };
  }
  return ctx;
}
