import type {
  ResolvedTheme,
  StorageAdapter,
  ThemeAdapter,
  ThemeMode,
  ThemeSnapshot,
} from 'app-frontend';
import { colorScheme } from 'nativewind';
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
 * Native theme adapter backed by `mobileStorage` + `Appearance`.
 *
 * Updates NativeWind imperatively via `colorScheme.set(resolved)` only when
 * the resolved scheme actually changes, avoiding `useColorScheme()` hook loops
 * on Android when the tab navigator mounts.
 */
export function createMobileThemeAdapter(storage: StorageAdapter): ThemeAdapter {
  let mode: ThemeMode = 'system';
  let snapshot: ThemeSnapshot = DEFAULT_SNAPSHOT;
  let initialized = false;
  let lastApplied: ResolvedTheme | null = null;
  const listeners = new Set<() => void>();

  const resolve = (nextMode: ThemeMode): ResolvedTheme => {
    if (nextMode === 'light' || nextMode === 'dark') return nextMode;
    return systemScheme();
  };

  const apply = (): void => {
    if (lastApplied === snapshot.resolved) return;
    lastApplied = snapshot.resolved;
    colorScheme.set(snapshot.resolved);
  };

  const recompute = (notify: boolean): void => {
    const nextResolved = resolve(mode);
    if (snapshot.mode === mode && snapshot.resolved === nextResolved) return;
    snapshot = { mode, resolved: nextResolved };
    apply();
    if (notify) {
      for (const listener of listeners) listener();
    }
  };

  const ensureInitialized = (): void => {
    if (initialized) return;
    initialized = true;
    const stored = storage.getItem(THEME_STORAGE_KEY);
    mode = isThemeMode(stored) ? stored : 'system';
    snapshot = { mode, resolved: resolve(mode) };
    apply();
    Appearance.addChangeListener(() => {
      if (mode === 'system') {
        recompute(true);
      }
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
      mode = nextMode;
      storage.setItem(THEME_STORAGE_KEY, nextMode);
      recompute(true);
      return snapshot;
    },

    apply() {
      ensureInitialized();
      apply();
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
