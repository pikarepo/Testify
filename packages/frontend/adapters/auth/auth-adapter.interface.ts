import type { AuthSession, ProfileSnapshot } from 'app-domain';

export interface AuthSessionPayload {
  session: AuthSession;
  profile: ProfileSnapshot;
}

/**
 * The HTTP client only needs token access. Auth hooks persist the full
 * session + profile so a reload can restore the signed-in UI before `/auth/me`
 * resolves.
 */
export interface AuthAdapter {
  isSignedIn(): boolean;
  getToken(): Promise<string | null>;
  getRefreshToken(): Promise<string | null>;
  getProfile(): Promise<ProfileSnapshot | null>;
  setSession(payload: AuthSessionPayload): Promise<void>;
  updateSession(session: AuthSession): Promise<void>;
  updateProfile(profile: ProfileSnapshot): Promise<void>;
  clear(): Promise<void>;
}
