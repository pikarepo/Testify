import { useTheme } from 'app-frontend';
import { colorScheme } from 'nativewind';
import { useEffect, useRef } from 'react';
import { Appearance } from 'react-native';

/**
 * Bridges the shared theme adapter to NativeWind so every `dark:` utility and
 * the status bar switch together.
 *
 * NativeWind's colorScheme.set() forces Appearance, which notifies every
 * useColorScheme consumer and can loop with the tab bar on Android
 * ("Maximum update depth exceeded"). This provider therefore sets NativeWind
 * only when the resolved theme actually changes, and only once per value.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { mode, resolved } = useTheme();
  const applied = useRef<string | null>(null);

  useEffect(() => {
    const next = resolved;
    if (applied.current === next) return;
    applied.current = next;
    // Keep Appearance in sync without forcing a re-render loop: setting the
    // resolved value (not 'system') is still a change only when it differs.
    try {
      Appearance.setColorScheme(next);
    } catch {
      // Appearance may be unavailable in some environments; NativeWind below
      // still applies the scheme.
    }
    colorScheme.set(next);
  }, [resolved]);

  return children;
}
