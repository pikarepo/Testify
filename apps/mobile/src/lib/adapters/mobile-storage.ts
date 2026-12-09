import type { StorageAdapter } from 'app-frontend';
import Storage from 'expo-sqlite/kv-store';

/**
 * Native key/value storage backed by SQLite.
 *
 * The frontend's `StorageAdapter` contract is synchronous, and so is
 * `expo-sqlite/kv-store`. Reads happen on the UI thread but only for tiny
 * records (a cached profile and the theme preference), never for data lists.
 *
 * Failures are swallowed on purpose: a broken store must behave like an empty
 * one so the app still boots.
 */
export const mobileStorage: StorageAdapter = {
  getItem(key) {
    try {
      return Storage.getItemSync(key);
    } catch {
      return null;
    }
  },
  setItem(key, value) {
    try {
      Storage.setItemSync(key, value);
    } catch {
      // Ignore write failures; the in-memory value still drives this session.
    }
  },
  removeItem(key) {
    try {
      Storage.removeItemSync(key);
    } catch {
      // Nothing to do if removal is refused.
    }
  },
};
