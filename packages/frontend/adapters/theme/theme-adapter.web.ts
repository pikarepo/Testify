import type { StorageAdapter } from '../storage';
import { storageAdapter } from '../storage';
import type {
  ResolvedTheme,
  ThemeAdapter,
  ThemeMode,
  ThemeSnapshot,
} from './theme-adapter.interface';

export const THEME_STORAGE_KEY = 'physics-theme';

const SERVER_SNAPSHOT: ThemeSnapshot = { mode: 'system', resolved: 'light' };

function isThemeMode(value: string | null): value is ThemeMode {
  return value === 'light' || value === 'dark' || value === 'system';
}

function browserMedia(): MediaQueryList | null {
  try {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return null;
    }
    return window.matchMedia('(prefers-color-scheme: dark)');
  } catch {
    return null;
  }
}

/**
 * Persists the user's preference and resolves `system` against the OS setting.
 * The first paint is handled by a tiny inline script in the host document; this
 * adapter owns later changes and cross-tab synchronization.
 */
export function createWebThemeAdapter(storage: StorageAdapter = storageAdapter): ThemeAdapter {
  let mode: ThemeMode | null = null;
  let media: MediaQueryList | null = null;
  let snapshot = SERVER_SNAPSHOT;
  let initialized = false;
  const listeners = new Set<() => void>();

  const readMode = (): ThemeMode => {
    const stored = storage.getItem(THEME_STORAGE_KEY);
    return isThemeMode(stored) ? stored : 'system';
  };

  const resolve = (nextMode: ThemeMode): ResolvedTheme => {
    if (nextMode === 'light' || nextMode === 'dark') return nextMode;
    return media?.matches ? 'dark' : 'light';
  };

  const recompute = (notify: boolean): void => {
    const nextMode = mode ?? 'system';
    const nextResolved = resolve(nextMode);
    if (snapshot.mode === nextMode && snapshot.resolved === nextResolved) return;

    snapshot = { mode: nextMode, resolved: nextResolved };
    if (notify) {
      for (const listener of listeners) listener();
    }
  };

  const onSystemChange = (): void => {
    recompute(mode === 'system');
    if (mode === 'system') apply();
  };

  const onStorage = (event: StorageEvent): void => {
    if (event.key !== THEME_STORAGE_KEY) return;
    mode = readMode();
    recompute(true);
    apply();
  };

  const ensureInitialized = (): void => {
    if (initialized || typeof window === 'undefined') return;
    initialized = true;
    mode = readMode();
    media = browserMedia();
    media?.addEventListener('change', onSystemChange);
    window.addEventListener('storage', onStorage);
    recompute(false);
  };

  const apply = (): void => {
    if (typeof document === 'undefined') return;
    const resolved = snapshot.resolved;
    document.documentElement.dataset.theme = resolved;
    document.documentElement.classList?.toggle('dark', resolved === 'dark');
    document.documentElement.style.colorScheme = resolved;
  };

  return {
    getSnapshot() {
      ensureInitialized();
      return snapshot;
    },

    getServerSnapshot() {
      return SERVER_SNAPSHOT;
    },

    setMode(nextMode) {
      ensureInitialized();
      mode = nextMode;
      storage.setItem(THEME_STORAGE_KEY, nextMode);
      recompute(true);
      apply();
      return snapshot;
    },

    apply,

    subscribe(listener) {
      ensureInitialized();
      listeners.add(listener);
      apply();
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
