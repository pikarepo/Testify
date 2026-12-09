import { useTheme } from 'app-frontend';
import { colorScheme } from 'nativewind';
import { useEffect } from 'react';

/**
 * Bridges the shared theme adapter to NativeWind so every `dark:` utility and
 * the status bar switch together.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { resolved } = useTheme();

  useEffect(() => {
    colorScheme.set(resolved);
  }, [resolved]);

  return children;
}
