import type { StorageAdapter, ThemeAdapter, ThemeSnapshot } from 'app-frontend';

export const THEME_STORAGE_KEY = 'physics-theme';

const DEFAULT_SNAPSHOT: ThemeSnapshot = { mode: 'light', resolved: 'light' };

/**
 * Fixed light theme for mobile. The OS-scheme listener plus NativeWind
 * re-rendered the tab navigator in a loop ("Maximum update depth exceeded"),
 * so this adapter never reacts to Appearance changes.
 */
export function createMobileThemeAdapter(_storage: StorageAdapter): ThemeAdapter {
  let snapshot: ThemeSnapshot = DEFAULT_SNAPSHOT;
  let initialized = false;
  const listeners = new Set<() => void>();

  const ensureInitialized = (): void => {
    if (initialized) return;
    initialized = true;
    snapshot = DEFAULT_SNAPSHOT;
  };

  return {
    getSnapshot() {
      ensureInitialized();
      return snapshot;
    },

    getServerSnapshot() {
      return DEFAULT_SNAPSHOT;
    },

    setMode() {
      ensureInitialized();
      return snapshot;
    },

    apply() {
      // Light is the default; nothing to apply on native.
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
