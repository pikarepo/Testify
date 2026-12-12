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
    resolved; // Re-run when the resolved theme changes.
    themeAdapter.apply();
    // biome-ignore lint/correctness/useExhaustiveDependencies: resolved is a re-run trigger, not used in the body
  }, [resolved]);

  return children;
}
