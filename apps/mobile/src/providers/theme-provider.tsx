import { themeAdapter, useTheme } from 'app-frontend';
import { useEffect } from 'react';

/**
 * Syncs the mobile theme adapter with NativeWind on mount and whenever the
 * resolved theme changes. Uses the imperative `themeAdapter.apply()` path
 * rather than NativeWind's `useColorScheme()` hook to avoid Android render loops.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { resolved } = useTheme();

  useEffect(() => {
    void resolved;
    themeAdapter.apply();
  }, [resolved]);

  return children;
}
