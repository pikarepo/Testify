import type { ProfileSnapshot } from 'app-domain';

export interface AuthSessionPayload {
  profile: ProfileSnapshot;
}

/**
 * Better Auth owns the session in an httpOnly cookie. The frontend only caches
 * the non-sensitive profile so a reload can paint the signed-in UI before
 * `/auth/me` confirms the cookie.
 */
export interface AuthAdapter {
  isSignedIn(): boolean;
  getProfile(): Promise<ProfileSnapshot | null>;
  setSession(payload: AuthSessionPayload): Promise<void>;
  updateProfile(profile: ProfileSnapshot): Promise<void>;
  clear(): Promise<void>;
}
