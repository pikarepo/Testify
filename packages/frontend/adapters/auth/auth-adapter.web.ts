import type { ProfileSnapshot } from 'app-domain';
import { type StorageAdapter, storageAdapter } from '../storage';
import type { AuthAdapter, AuthSessionPayload } from './auth-adapter.interface';

/** Non-sensitive profile cache. The session itself lives in an httpOnly cookie. */
export const DEFAULT_STORAGE_KEY = 'testify:auth-profile';

/** Emitted when the cached profile is written or cleared, so nav bars can react. */
export const AUTH_CHANGED_EVENT = 'test-platform:auth-changed';

/**
 * Cross-platform auth-change pub/sub. On web this is also mirrored to the
 * window event so storage-event listeners keep working; on native there is
 * no window, so this listener set is the only channel. That matters: without
 * it `useAuthStatus`/`useMe` never react to sign-in or sign-out at all.
 */
const authChangedListeners = new Set<() => void>();

export function subscribeAuthChanged(listener: () => void): () => void {
  authChangedListeners.add(listener);
  return () => {
    authChangedListeners.delete(listener);
  };
}

/** Notify every `useAuthStatus` subscriber (web DOM event + cross-platform set). */
export function emitAuthChanged(): void {
  for (const listener of authChangedListeners) listener();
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
  // `isSignedIn` is read on every request and every auth-store render check.
  // Parsing a stored profile each time is a synchronous main-thread cost that
  // is especially visible while scrolling or typing on a low-end phone, so
  // keep the validated profile in memory and re-read only when this tab or
  // another tab changes it.
  let cached = false;
  let profile: ProfileSnapshot | null = null;
  let watchingStorage = false;

  const read = (): ProfileSnapshot | null => {
    try {
      const raw = storage.getItem(storageKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return isStoredProfile(parsed) ? parsed.profile : null;
    } catch {
      return null;
    }
  };

  const invalidate = (): void => {
    cached = false;
    profile = null;
  };

  const watchStorage = (): void => {
    if (watchingStorage || typeof window === 'undefined') return;
    if (typeof window.addEventListener !== 'function') return;
    watchingStorage = true;
    window.addEventListener('storage', (event) => {
      // `key === null` is the storage.clear() event.
      if (event.key === storageKey || event.key === null) invalidate();
    });
  };

  const current = (): ProfileSnapshot | null => {
    watchStorage();
    if (!cached) {
      profile = read();
      cached = true;
    }
    return profile;
  };

  const write = (next: ProfileSnapshot): void => {
    storage.setItem(storageKey, JSON.stringify({ profile: next }));
    profile = next;
    cached = true;
  };

  return {
    isSignedIn(): boolean {
      return Boolean(current());
    },

    async getProfile(): Promise<ProfileSnapshot | null> {
      return current();
    },

    async setSession({ profile: next }: AuthSessionPayload): Promise<void> {
      write(next);
      emitAuthChanged();
    },

    async updateProfile(next: ProfileSnapshot): Promise<void> {
      write(next);
      emitAuthChanged();
    },

    async clear(): Promise<void> {
      storage.removeItem(storageKey);
      profile = null;
      cached = true;
      emitAuthChanged();
    },
  };
}
