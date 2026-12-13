import type { ProfileSnapshot } from 'app-domain';
import type { tokenType } from 'app-shared';

export interface AuthSessionPayload {
  profile: ProfileSnapshot;
  /** Native clients may receive a bearer session token (no shared cookie jar). */
  accessToken?: tokenType | null;
}

/**
 * Web keeps the session in an httpOnly cookie and only caches the profile.
 * Native may also store a bearer session token returned by the mobile handoff.
 */
export interface AuthAdapter {
  isSignedIn(): boolean;
  getProfile(): Promise<ProfileSnapshot | null>;
  /** Optional bearer token for native/mobile clients. */
  getAccessToken?(): Promise<string | null>;
  setSession(payload: AuthSessionPayload): Promise<void>;
  updateProfile(profile: ProfileSnapshot): Promise<void>;
  clear(): Promise<void>;
}
