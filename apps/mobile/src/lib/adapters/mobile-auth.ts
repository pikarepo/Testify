import type { AuthAdapter, StorageAdapter } from 'app-frontend';
import { createNativeAuthAdapter } from 'app-frontend';

/**
 * Native auth cache. The rules live in `app-frontend`; this file only uses the
 * mobile storage.
 */
export function createMobileAuthAdapter(storage: StorageAdapter): AuthAdapter {
  return createNativeAuthAdapter(storage);
}
