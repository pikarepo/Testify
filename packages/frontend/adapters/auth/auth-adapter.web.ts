import type { ProfileSnapshot } from 'app-domain';
import { storageAdapter, type StorageAdapter } from '../storage';
import type { AuthAdapter, AuthSessionPayload } from './auth-adapter.interface';

/**
 * Matches the storage key and payload written by web/common.js so the React
 * SDK and the vanilla app share one session.
 */
export const DEFAULT_STORAGE_KEY = 'physics-test-session';

/** Emitted when the web session is written or cleared, so nav bars can react. */
export const AUTH_CHANGED_EVENT = 'test-platform:auth-changed';

function emitAuthChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(AUTH_CHANGED_EVENT));
  }
}

interface StoredSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  profile: ProfileSnapshot | null;
}

function isStoredSession(value: unknown): value is StoredSession {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.accessToken === 'string' && typeof candidate.refreshToken === 'string';
}

export function createWebAuthAdapter(
  storageKey: string = DEFAULT_STORAGE_KEY,
  storage: StorageAdapter = storageAdapter,
): AuthAdapter {
  const read = (): StoredSession | null => {
    try {
      const raw = storage.getItem(storageKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return isStoredSession(parsed) ? parsed : null;
    } catch {
      return null;
    }
  };

  const write = (session: StoredSession): void => {
    storage.setItem(storageKey, JSON.stringify(session));
  };

  return {
    isSignedIn(): boolean {
      return Boolean(read()?.accessToken);
    },

    async getToken(): Promise<string | null> {
      return read()?.accessToken ?? null;
    },

    async getRefreshToken(): Promise<string | null> {
      return read()?.refreshToken ?? null;
    },

    async getProfile(): Promise<ProfileSnapshot | null> {
      return read()?.profile ?? null;
    },

    async setSession({ session, profile }: AuthSessionPayload): Promise<void> {
      write({
        accessToken: session.accessToken,
        refreshToken: session.refreshToken,
        expiresAt: session.expiresAt,
        profile,
      });
      emitAuthChanged();
    },

    async updateSession(session): Promise<void> {
      const current = read();
      write({
        accessToken: session.accessToken,
        refreshToken: session.refreshToken,
        expiresAt: session.expiresAt,
        profile: current?.profile ?? null,
      });
      emitAuthChanged();
    },

    async updateProfile(profile: ProfileSnapshot): Promise<void> {
      const current = read();
      if (!current) return;
      write({ ...current, profile });
      emitAuthChanged();
    },

    async clear(): Promise<void> {
      storage.removeItem(storageKey);
      emitAuthChanged();
    },
  };
}
