import type { StorageAdapter } from './storage-adapter.interface';
import { createWebStorageAdapter } from './storage-adapter.web';

let active: StorageAdapter = createWebStorageAdapter();

/** Swap localStorage for cookies, native secure storage or a test double. */
export function configureStorageAdapter(adapter: StorageAdapter): void {
  active = adapter;
}

/** Stable facade imported by auth, theme and host applications. */
export const storageAdapter: StorageAdapter = {
  getItem: (key) => active.getItem(key),
  setItem: (key, value) => active.setItem(key, value),
  removeItem: (key) => active.removeItem(key),
};
