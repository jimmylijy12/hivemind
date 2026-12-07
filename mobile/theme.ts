import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Appearance } from 'react-native';

const THEME_KEY = 'hivemind-theme';

/** Brand: one honey accent (HiveMind → hive → honey; also matches the orange mascot).
 * `honey` is for fills; text and icons on the page background use COLORS[x].brand, which is
 * darker in light mode so it stays readable. Text on honey fills uses `onHoney`. */
export const BRAND = {
  honey: '#F5A524',
  honeyDeep: '#E08A0B',
  onHoney: '#1C1405',
} as const;

export const ACCENT_GRADIENT = ['#FFCB57', '#F5A524', '#E8870F'] as const;

export const COLORS = {
  dark: {
    bg: '#0D0D0D',
    card: '#1A1A1A',
    border: '#2A2A2A',
    text: '#FFFFFF',
    muted: '#888888',
    accent: '#FFFFFF',
    brand: '#F7B23B',
  },
  light: {
    bg: '#FAF8F5',
    card: '#FFFEFB',
    border: '#EAE4D8',
    text: '#1C1917',
    muted: '#78716C',
    accent: '#111111',
    brand: '#B87306',
  },
};

interface ThemeContextValue {
  isDark: boolean;
  colors: typeof COLORS.dark;
  toggleTheme: () => void;
  themeLoaded: boolean;
}

const ThemeContext = createContext<ThemeContextValue>({
  isDark: true,
  colors: COLORS.dark,
  toggleTheme: () => {},
  themeLoaded: false,
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  // Until the user picks a theme in Profile, follow the phone's light/dark setting
  // (app.json declares userInterfaceStyle "automatic", but the app always started light).
  const [isDark, setIsDark] = useState(Appearance.getColorScheme() === 'dark');
  const [themeLoaded, setThemeLoaded] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(THEME_KEY)
      .then((val) => {
        if (val !== null) {
          setIsDark(val === 'dark');
        }
        setThemeLoaded(true);
      })
      .catch(() => {
        setThemeLoaded(true);
      });
  }, []);

  const toggleTheme = () => {
    setIsDark((prev) => {
      const next = !prev;
      AsyncStorage.setItem(THEME_KEY, next ? 'dark' : 'light').catch(() => {});
      return next;
    });
  };

  const colors = isDark ? COLORS.dark : COLORS.light;

  return React.createElement(
    ThemeContext.Provider,
    { value: { isDark, colors, toggleTheme, themeLoaded } },
    children
  );
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
