import type { ProfileSnapshot } from 'app-domain';
import { type StorageAdapter, storageAdapter } from '../storage';
import type { AuthAdapter, AuthSessionPayload } from './auth-adapter.interface';

/** Non-sensitive profile cache. The session itself lives in an httpOnly cookie. */
export const DEFAULT_STORAGE_KEY = 'testify:auth-profile';

/** Emitted when the cached profile is written or cleared, so nav bars can react. */
export const AUTH_CHANGED_EVENT = 'test-platform:auth-changed';

function emitAuthChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(AUTH_CHANGED_EVENT));
  }
}

interface StoredProfile {
  profile: ProfileSnapshot;
}

function isProfile(value: unknown): value is ProfileSnapshot {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.email === 'string' &&
    (candidate.role === 'student' || candidate.role === 'admin')
  );
}

function isStoredProfile(value: unknown): value is StoredProfile {
  return (
    Boolean(value && typeof value === 'object') &&
    isProfile((value as { profile?: unknown }).profile)
  );
}

export function createWebAuthAdapter(
  storageKey: string = DEFAULT_STORAGE_KEY,
  storage: StorageAdapter = storageAdapter,
): AuthAdapter {
  const read = (): StoredProfile | null => {
    try {
      const raw = storage.getItem(storageKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return isStoredProfile(parsed) ? parsed : null;
    } catch {
      return null;
    }
  };

  const write = (profile: ProfileSnapshot): void => {
    storage.setItem(storageKey, JSON.stringify({ profile }));
  };

  return {
    isSignedIn(): boolean {
      return Boolean(read()?.profile);
    },

    async getProfile(): Promise<ProfileSnapshot | null> {
      return read()?.profile ?? null;
    },

    async setSession({ profile }: AuthSessionPayload): Promise<void> {
      write(profile);
      emitAuthChanged();
    },

    async updateProfile(profile: ProfileSnapshot): Promise<void> {
      write(profile);
      emitAuthChanged();
    },

    async clear(): Promise<void> {
      storage.removeItem(storageKey);
      emitAuthChanged();
    },
  };
}
