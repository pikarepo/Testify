import type { ProfileSnapshot, Role } from 'app-domain';
import type { Id, nameType } from 'app-shared';
import { authAdapter } from '../../adapters/auth';
import { getApiBaseUrl, type HttpRequestOptions, http } from '../../lib';

export interface AuthResult {
  profile: ProfileSnapshot;
}

export type GoogleReturnPath = '/' | '/admin';

export function googleAuthUrl(next: GoogleReturnPath = '/'): string {
  return `${getApiBaseUrl()}/auth/google?next=${encodeURIComponent(next)}`;
}

/** Navigate the browser into the API's Better Auth Google redirect. */
export function beginGoogleSignIn(next: GoogleReturnPath = '/'): void {
  if (typeof window === 'undefined') {
    throw new Error('Google sign-in requires a browser.');
  }
  window.location.assign(googleAuthUrl(next));
}

const AUTH_ERROR_KEYS = ['error', 'error_code', 'error_description'] as const;

function scrubAuthParams(): void {
  if (typeof window === 'undefined') return;
  const search = new URLSearchParams(window.location.search);
  let changed = false;
  for (const key of ['auth', ...AUTH_ERROR_KEYS]) {
    if (search.has(key)) {
      search.delete(key);
      changed = true;
    }
  }
  if (!changed) return;
  const clean = search.toString();
  window.history.replaceState(null, '', window.location.pathname + (clean ? `?${clean}` : ''));
}

/**
 * Better Auth redirects back to `?auth=google` after the callback. The session
 * is already in an httpOnly cookie; this verifies it through `/auth/me` and
 * caches only the profile. No token ever appears in the URL or localStorage.
 */
export async function completeGoogleSignIn(
  fetchProfile: () => Promise<ProfileSnapshot> = () => http.get<ProfileSnapshot>('/auth/me'),
): Promise<AuthResult | null> {
  if (typeof window === 'undefined') return null;

  const search = new URLSearchParams(window.location.search);
  const marker = search.get('auth');
  const error = search.get('error_description') ?? search.get('error');
  if (!marker && !error) return null;

  scrubAuthParams();
  if (error) throw new Error(error);
  if (marker !== 'google') return null;

  const profile = await fetchProfile();
  const result: AuthResult = { profile };
  await authAdapter.setSession(result);
  return result;
}

export class AuthService {
  logout(): Promise<null> {
    return http.post<null>('/auth/logout');
  }

  me(options?: HttpRequestOptions): Promise<ProfileSnapshot> {
    return http.get<ProfileSnapshot>('/auth/me', options);
  }

  listUsers(options?: HttpRequestOptions): Promise<ProfileSnapshot[]> {
    return http.get<ProfileSnapshot[]>('/auth/users', options);
  }

  updateUser(
    userId: Id,
    patch: {
      fullName?: nameType;
      role?: Role;
      classId?: Id | null;
      semesterId?: Id | null;
    },
  ): Promise<ProfileSnapshot> {
    return http.patch<ProfileSnapshot>(`/auth/users/${encodeURIComponent(userId)}`, patch);
  }

  setRole(userId: Id, role: Role): Promise<ProfileSnapshot> {
    return http.patch<ProfileSnapshot>(`/auth/users/${encodeURIComponent(userId)}/role`, { role });
  }

  deleteUser(userId: Id): Promise<{ deleted: boolean }> {
    return http.delete<{ deleted: boolean }>(`/auth/users/${encodeURIComponent(userId)}`);
  }
}

export const authService = new AuthService();
