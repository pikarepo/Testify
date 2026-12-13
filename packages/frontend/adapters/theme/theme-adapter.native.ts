import type { StorageAdapter } from '../storage/storage-adapter.interface';
import type {
  ResolvedTheme,
  ThemeAdapter,
  ThemeMode,
  ThemeSnapshot,
} from './theme-adapter.interface';

export const NATIVE_THEME_KEY = 'physics-theme';

/** What the host app must supply from its native theme library. */
export interface NativeThemeBindings {
  /** Current system scheme, e.g. React Native `Appearance.getColorScheme()`. */
  getColorScheme(): 'light' | 'dark' | null;
  /** Push the resolved scheme into the styling layer, e.g. NativeWind. */
  setColorScheme(scheme: ResolvedTheme): void;
  /** Subscribe to system changes, e.g. `Appearance.addChangeListener`. */
  addChangeListener(listener: () => void): void;
}

const DEFAULT_SNAPSHOT: ThemeSnapshot = { mode: 'system', resolved: 'light' };

function isThemeMode(value: string | null): value is ThemeMode {
  return value === 'light' || value === 'dark' || value === 'system';
}

/**
 * Native theme adapter backed by the shared storage seam and the host's theme
 * bindings. The styling layer is updated only when the resolved scheme actually
 * changes, to avoid hook loops on Android when the tab navigator mounts.
 */
export function createNativeThemeAdapter(
  storage: StorageAdapter,
  bindings: NativeThemeBindings,
): ThemeAdapter {
  let mode: ThemeMode = 'system';
  let snapshot: ThemeSnapshot = DEFAULT_SNAPSHOT;
  let initialized = false;
  let lastApplied: ResolvedTheme | null = null;
  const listeners = new Set<() => void>();

  const resolve = (nextMode: ThemeMode): ResolvedTheme => {
    if (nextMode === 'light' || nextMode === 'dark') return nextMode;
    return bindings.getColorScheme() === 'dark' ? 'dark' : 'light';
  };

  const apply = (): void => {
    if (lastApplied === snapshot.resolved) return;
    lastApplied = snapshot.resolved;
    bindings.setColorScheme(snapshot.resolved);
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
    const stored = storage.getItem(NATIVE_THEME_KEY);
    mode = isThemeMode(stored) ? stored : 'system';
    snapshot = { mode, resolved: resolve(mode) };
    apply();
    bindings.addChangeListener(() => {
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
      storage.setItem(NATIVE_THEME_KEY, nextMode);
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
