import type { ProfileSnapshot } from 'app-domain';

import type { StorageAdapter } from '../storage/storage-adapter.interface';
import type { AuthAdapter, AuthSessionPayload } from './auth-adapter.interface';
import { emitAuthChanged } from './auth-adapter.web';

/** Preferences keys, shared with the web app's profile cache format. */
export const NATIVE_PROFILE_KEY = 'testify:auth-profile';
export const NATIVE_TOKEN_KEY = 'go-quiz:auth-token';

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
 * Native auth cache.
 *
 * The browser cookie jar used during Google sign-in is not reliably readable by
 * the app, so native sign-in can also persist a session token returned by the
 * server handoff endpoint. The token is sent as a Bearer header by the HTTP
 * client. The profile is cached so signed-in UI can paint before /auth/me.
 *
 * Every mutation also re-emits over `emitAuthChanged`, because native has no
 * DOM event and the shared `useAuthStatus` hook needs a real push to flip.
 */
export function createNativeAuthAdapter(storage: StorageAdapter): AuthAdapter {
  let cached = false;
  let profile: ProfileSnapshot | null = null;

  const read = (): ProfileSnapshot | null => {
    try {
      const raw = storage.getItem(NATIVE_PROFILE_KEY);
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
    storage.setItem(NATIVE_PROFILE_KEY, JSON.stringify({ profile: next }));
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

    async getAccessToken() {
      try {
        return storage.getItem(NATIVE_TOKEN_KEY);
      } catch {
        return null;
      }
    },

    async setSession({ profile: next, accessToken }: AuthSessionPayload) {
      // Always replace the stored token. A sign-in that only sets cookies (no
      // handoff code) must not leave a previous account's bearer token behind:
      // it would be sent instead of the new session and could authenticate as
      // the old user.
      try {
        if (accessToken) storage.setItem(NATIVE_TOKEN_KEY, accessToken);
        else storage.removeItem(NATIVE_TOKEN_KEY);
      } catch {
        // ignore; profile still enables UI, but requests may need re-auth
      }
      write(next);
    },

    async updateProfile(next) {
      write(next);
    },

    async clear() {
      storage.removeItem(NATIVE_PROFILE_KEY);
      storage.removeItem(NATIVE_TOKEN_KEY);
      profile = null;
      cached = true;
      emitAuthChanged();
    },
  };
}
