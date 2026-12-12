import { useTheme } from 'app-frontend';
import { colorScheme } from 'nativewind';
import { useEffect, useRef } from 'react';

/**
 * Bridges the shared theme adapter to NativeWind so every `dark:` utility and
 * the status bar switch together.
 *
 * `colorScheme.set` maps to `Appearance.setColorScheme`, which forces the OS
 * scheme. Passing `system` (rather than the resolved value) keeps the OS in
 * charge when the user has not overridden it, so OS theme changes still apply.
 *
 * The applied value is tracked in a ref and only sent when it changes.
 * `colorScheme.set('system')` fires an Appearance change that re-renders
 * every `useColorScheme` consumer (bottom tabs included); without this
 * guard the effect re-runs on each render and loops forever
 * ("Maximum update depth exceeded" on the tab bar).
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { mode, resolved } = useTheme();
  const applied = useRef<string | null>(null);

  useEffect(() => {
    const next = mode === 'system' ? 'system' : resolved;
    if (applied.current === next) return;
    applied.current = next;
    colorScheme.set(next);
  }, [mode, resolved]);

  return children;
}
