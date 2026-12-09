import type { ProfileSnapshot } from 'app-domain';
import {
  type AuthAdapter,
  type AuthSessionPayload,
  emitAuthChanged,
  type StorageAdapter,
} from 'app-frontend';

/** Preferences key shared with the web app's profile cache format. */
export const MOBILE_PROFILE_KEY = 'testify:auth-profile';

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

/**
 * Native profile cache. The session itself lives in the Better Auth cookie
 * jar; this adapter only remembers the non-sensitive profile so the signed-in
 * UI can paint before `/auth/me` confirms it.
 *
 * Every mutation also re-emits over `emitAuthChanged`, because native has no
 * DOM event and the shared `useAuthStatus` hook needs a real push to flip.
 */
export function createMobileAuthAdapter(storage: StorageAdapter): AuthAdapter {
  let cached = false;
  let profile: ProfileSnapshot | null = null;

  const read = (): ProfileSnapshot | null => {
    try {
      const raw = storage.getItem(MOBILE_PROFILE_KEY);
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      return isStoredProfile(parsed) ? parsed.profile : null;
    } catch {
      return null;
    }
  };

  const current = (): ProfileSnapshot | null => {
    if (!cached) {
      profile = read();
      cached = true;
    }
    return profile;
  };

  const write = (next: ProfileSnapshot): void => {
    storage.setItem(MOBILE_PROFILE_KEY, JSON.stringify({ profile: next }));
    profile = next;
    cached = true;
    emitAuthChanged();
  };

  return {
    isSignedIn() {
      return Boolean(current());
    },

    async getProfile() {
      return current();
    },

    async setSession({ profile: next }: AuthSessionPayload) {
      write(next);
    },

    async updateProfile(next) {
      write(next);
    },

    async clear() {
      storage.removeItem(MOBILE_PROFILE_KEY);
      profile = null;
      cached = true;
      emitAuthChanged();
    },
  };
}
