import React, { useEffect } from 'react';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useTheme } from '../theme';

/** Dev-only: hivemind://test-theme?mode=dark|light sets the theme, then returns home. */
export default function TestTheme() {
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const { isDark, toggleTheme } = useTheme();
  const want = mode === 'dark';
  useEffect(() => {
    if (__DEV__ && want !== isDark) toggleTheme();
  }, []);
  return <Redirect href="/" />;
}
