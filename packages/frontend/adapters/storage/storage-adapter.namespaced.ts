import type { StorageAdapter } from './storage-adapter.interface';

/** Prefix every key, e.g. namespace `physics` turns `theme` into `physics:theme`. */
export function createNamespacedStorageAdapter(
  adapter: StorageAdapter,
  namespace: string,
): StorageAdapter {
  const prefix = `${namespace}:`;
  return {
    getItem: (key) => adapter.getItem(`${prefix}${key}`),
    setItem: (key, value) => adapter.setItem(`${prefix}${key}`, value),
    removeItem: (key) => adapter.removeItem(`${prefix}${key}`),
  };
}
