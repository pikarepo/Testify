import { createNativeStorageAdapter, type StorageAdapter } from 'app-frontend';
import Storage from 'expo-sqlite/kv-store';

/**
 * Native key/value storage backed by SQLite. The adapter logic lives in
 * `app-frontend`; this file only supplies the platform store.
 */
export const mobileStorage: StorageAdapter = createNativeStorageAdapter(Storage);
