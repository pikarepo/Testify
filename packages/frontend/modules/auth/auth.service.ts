import type { AuthSession, ProfileSnapshot, Role } from 'app-domain';
import { authAdapter } from '../../adapters/auth';
import { getApiBaseUrl, http } from '../../lib';

export interface AuthResult {
  session: AuthSession;
  profile: ProfileSnapshot;
}

export interface RefreshResult {
  session: AuthSession;
}

export type GoogleReturnPath = '/' | '/admin';

export function googleAuthUrl(next: GoogleReturnPath = '/'): string {
  return `${getApiBaseUrl()}/auth/google?next=${encodeURIComponent(next)}`;
}

/** Navigate the browser into the API's Google OAuth redirect. */
export function beginGoogleSignIn(next: GoogleReturnPath = '/'): void {
  if (typeof window === 'undefined') {
    throw new Error('Google sign-in requires a browser.');
  }
  window.location.assign(googleAuthUrl(next));
}

const OAUTH_KEYS = [
  'access_token',
  'refresh_token',
  'expires_in',
  'token_type',
  'error',
  'error_code',
  'error_description',
] as const;

function takeOAuthParams(): URLSearchParams | null {
  if (typeof window === 'undefined') return null;

  const hash = new URLSearchParams(
    window.location.hash.startsWith('#') ? window.location.hash.slice(1) : '',
  );
  const search = new URLSearchParams(window.location.search);

  // Supabase normally returns implicit-flow tokens in the fragment, but failed
  // redirects can arrive as query params. Read both so the UI can show a toast.
  const params = new URLSearchParams();
  for (const key of OAUTH_KEYS) {
    const value = hash.get(key) ?? search.get(key);
    if (value !== null) params.set(key, value);
  }

  const hasToken = Boolean(params.get('access_token'));
  const hasError = Boolean(params.get('error') || params.get('error_description'));
  if (!hasToken && !hasError) return null;

  const cleanSearch = new URLSearchParams(window.location.search);
  for (const key of OAUTH_KEYS) cleanSearch.delete(key);
  const query = cleanSearch.toString();
  window.history.replaceState(
    null,
    '',
    window.location.pathname + (query ? `?${query}` : ''),
  );
  return params;
}

/**
 * Call once on the page Supabase redirects back to. It reads the tokens from
 * the URL fragment, verifies them against `/auth/me`, stores the session and
 * removes the fragment so the tokens do not stay in the address bar/history.
 */
export async function completeGoogleSignIn(): Promise<AuthResult | null> {
  const params = takeOAuthParams();
  if (!params) return null;

  const error = params.get('error_description') || params.get('error');
  if (error) throw new Error(error);

  const accessToken = params.get('access_token');
  if (!accessToken) return null;

  const refreshToken = params.get('refresh_token') ?? '';
  const expiresIn = Number(params.get('expires_in') ?? '3600');
  const profile = await http.get<ProfileSnapshot>('/auth/me', {
    auth: false,
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  const session: AuthSession = {
    accessToken,
    refreshToken,
    expiresAt:
      Math.floor(Date.now() / 1000) +
      (Number.isFinite(expiresIn) ? expiresIn : 3600),
    user: { id: profile.id, email: profile.email },
  };
  const result: AuthResult = { session, profile };
  await authAdapter.setSession(result);
  return result;
}

export class AuthService {
  refresh(refreshToken: string): Promise<RefreshResult> {
    return http.post<RefreshResult>('/auth/refresh', { refreshToken }, { auth: false });
  }

  logout(): Promise<null> {
    return http.post<null>('/auth/logout');
  }

  me(): Promise<ProfileSnapshot> {
    return http.get<ProfileSnapshot>('/auth/me');
  }

  listUsers(): Promise<ProfileSnapshot[]> {
    return http.get<ProfileSnapshot[]>('/auth/users');
  }

  updateUser(
    userId: string,
    patch: {
      fullName?: string;
      role?: Role;
      classId?: string | null;
      semesterId?: string | null;
    },
  ): Promise<ProfileSnapshot> {
    return http.patch<ProfileSnapshot>(`/auth/users/${encodeURIComponent(userId)}`, patch);
  }

  setRole(userId: string, role: Role): Promise<ProfileSnapshot> {
    return http.patch<ProfileSnapshot>(
      `/auth/users/${encodeURIComponent(userId)}/role`,
      { role },
    );
  }

  deleteUser(userId: string): Promise<{ deleted: boolean }> {
    return http.delete<{ deleted: boolean }>(`/auth/users/${encodeURIComponent(userId)}`);
  }
}

export const authService = new AuthService();
