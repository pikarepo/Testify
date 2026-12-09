import type {
  ResolvedTheme,
  StorageAdapter,
  ThemeAdapter,
  ThemeMode,
  ThemeSnapshot,
} from 'app-frontend';
import { Appearance } from 'react-native';

export const THEME_STORAGE_KEY = 'physics-theme';

const DEFAULT_SNAPSHOT: ThemeSnapshot = { mode: 'system', resolved: 'light' };

function isThemeMode(value: string | null): value is ThemeMode {
  return value === 'light' || value === 'dark' || value === 'system';
}

function systemScheme(): ResolvedTheme {
  return Appearance.getColorScheme() === 'dark' ? 'dark' : 'light';
}

/**
 * Persists the user's theme choice and resolves `system` against the OS.
 * The visual application (NativeWind's colour scheme) happens in the theme
 * provider, which subscribes to this adapter.
 */
export function createMobileThemeAdapter(storage: StorageAdapter): ThemeAdapter {
  let snapshot: ThemeSnapshot = DEFAULT_SNAPSHOT;
  let initialized = false;
  const listeners = new Set<() => void>();

  const recompute = (nextMode: ThemeMode, notify: boolean): void => {
    const resolved = nextMode === 'system' ? systemScheme() : nextMode;
    if (snapshot.mode === nextMode && snapshot.resolved === resolved) return;
    snapshot = { mode: nextMode, resolved };
    if (notify) {
      for (const listener of listeners) listener();
    }
  };

  const ensureInitialized = (): void => {
    if (initialized) return;
    initialized = true;
    const stored = storage.getItem(THEME_STORAGE_KEY);
    const mode = isThemeMode(stored) ? stored : 'system';
    snapshot = { mode, resolved: mode === 'system' ? systemScheme() : mode };

    Appearance.addChangeListener(() => {
      if (snapshot.mode === 'system') recompute('system', true);
    });
  };

  return {
    getSnapshot() {
      ensureInitialized();
      return snapshot;
    },

    getServerSnapshot() {
      return DEFAULT_SNAPSHOT;
    },

    setMode(nextMode) {
      ensureInitialized();
      storage.setItem(THEME_STORAGE_KEY, nextMode);
      recompute(nextMode, true);
      return snapshot;
    },

    apply() {
      // NativeWind's colour scheme is set from the provider's effect.
    },

    subscribe(listener) {
      ensureInitialized();
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
