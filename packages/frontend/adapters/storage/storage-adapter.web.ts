import type { StorageAdapter } from './storage-adapter.interface';

function webStorage(): Storage | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Uses localStorage by default. The backing store is resolved per call so a
 * module loaded during SSR still works once it reaches the browser.
 */
export function createWebStorageAdapter(storage?: Storage): StorageAdapter {
  const resolve = () => storage ?? webStorage();

  return {
    getItem(key) {
      try {
        return resolve()?.getItem(key) ?? null;
      } catch {
        return null;
      }
    },

    setItem(key, value) {
      try {
        resolve()?.setItem(key, value);
      } catch {
        // Quota and privacy failures must not break the caller.
      }
    },

    removeItem(key) {
      try {
        resolve()?.removeItem(key);
      } catch {
        // Nothing else to do if storage refuses removal.
      }
    },
  };
}

export function createMemoryStorageAdapter(
  initial: Record<string, string> = {},
): StorageAdapter {
  const values = new Map(Object.entries(initial));

  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    removeItem: (key) => {
      values.delete(key);
    },
  };
}
