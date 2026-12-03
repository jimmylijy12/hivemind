import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const THEME_KEY = 'hivemind-theme';

export const ACCENT_GRADIENT = ['#00D4FF', '#7B61FF', '#BF00FF'] as const;

export const COLORS = {
  dark: {
    bg: '#0D0D0D',
    card: '#1A1A1A',
    border: '#2A2A2A',
    text: '#FFFFFF',
    muted: '#888888',
    accent: '#FFFFFF',
  },
  light: {
    bg: '#FAF8F5',
    card: '#FFFEFB',
    border: '#EAE4D8',
    text: '#1C1917',
    muted: '#78716C',
    accent: '#111111',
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
  const [isDark, setIsDark] = useState(false);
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
