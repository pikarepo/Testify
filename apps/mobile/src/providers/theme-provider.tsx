import { useTheme } from 'app-frontend';
import { colorScheme } from 'nativewind';
import { useEffect } from 'react';

/**
 * Bridges the shared theme adapter to NativeWind so every `dark:` utility and
 * the status bar switch together.
 *
 * `colorScheme.set` maps to `Appearance.setColorScheme`, which forces the OS
 * scheme. Passing `system` (rather than the resolved value) keeps the OS in
 * charge when the user has not overridden it, so OS theme changes still apply
 * and do not bounce back through the Appearance listener as extra renders.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { mode, resolved } = useTheme();

  useEffect(() => {
    colorScheme.set(mode === 'system' ? 'system' : resolved);
  }, [mode, resolved]);

  return children;
}
