/**
 * Small synchronous key/value seam used by auth and theme persistence.
 * Implementations must never throw: unavailable storage should behave like an
 * empty store so SSR, privacy mode and native shells can share the same code.
 */
export interface StorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}
