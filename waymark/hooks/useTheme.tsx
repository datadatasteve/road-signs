import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';

import { PALETTES, type Palette, type ThemeName } from '@/constants/design';
import { getSetting, setSetting } from '@/services/database';

export type ThemePreference = ThemeName | 'system';

type ThemeContextValue = {
  colors: Palette;
  theme: ThemeName;
  preference: ThemePreference;
  setPreference: (pref: ThemePreference) => void;
  ready: boolean;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

/**
 * Dark is the default per the spec; 'system' follows the OS and 'light' pins it.
 * The choice persists in the settings table alongside everything else, so there
 * is only one place state lives.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>('dark');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const stored = (await getSetting('theme')) as ThemePreference | undefined;
        if (!cancelled && stored) setPreferenceState(stored);
      } catch {
        // Database not ready yet — dark default stands.
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const setPreference = useCallback((pref: ThemePreference) => {
    setPreferenceState(pref);
    void setSetting('theme', pref);
  }, []);

  const theme: ThemeName =
    preference === 'system' ? (system === 'light' ? 'light' : 'dark') : preference;

  const value = useMemo<ThemeContextValue>(
    () => ({ colors: PALETTES[theme], theme, preference, setPreference, ready }),
    [theme, preference, setPreference, ready],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside <ThemeProvider>');
  return ctx;
}

/** Shorthand for the common case of only needing the palette. */
export function useColors(): Palette {
  return useTheme().colors;
}
