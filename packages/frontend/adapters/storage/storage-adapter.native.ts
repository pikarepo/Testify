import type { StorageAdapter } from './storage-adapter.interface';

/** The tiny synchronous store a native key/value library exposes. */
export interface SyncKeyValueStore {
  getItemSync(key: string): string | null;
  setItemSync(key: string, value: string): void;
  removeItemSync(key: string): void;
}

/**
 * Native key/value storage. The host app passes its own synchronous store
 * (for example Expo's `expo-sqlite/kv-store`), so this package never imports a
 * platform library.
 *
 * Failures are swallowed on purpose: a broken store must behave like an empty
 * one so the app still boots.
 */
export function createNativeStorageAdapter(store: SyncKeyValueStore): StorageAdapter {
  return {
    getItem(key) {
      try {
        return store.getItemSync(key);
      } catch {
        return null;
      }
    },
    setItem(key, value) {
      try {
        store.setItemSync(key, value);
      } catch {
        // Ignore write failures; the in-memory value still drives this session.
      }
    },
    removeItem(key) {
      try {
        store.removeItemSync(key);
      } catch {
        // Nothing to do if removal is refused.
      }
    },
  };
}
