import type { ProfileSnapshot } from 'app-domain';
import { authAdapter, getApiBaseUrl, http } from 'app-frontend';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';

/**
 * Native Google sign-in.
 *
 * The server's `/auth/google` endpoint always returns to the web origin, so
 * the native flow skips it: we ask Better Auth for the authorization URL with
 * our app scheme as the callback, run it in the system browser, and the
 * session cookie lands in the browser cookie jar. `/auth/me` (through the
 * shared client, which reuses that jar) then confirms the session and the
 * profile is cached exactly like on web. No token ever touches storage.
 */

export type NativeSignInResult = 'signed-in' | 'cancelled' | 'error';

export function makeRedirectUri(): string {
  return Linking.createURL('auth/callback');
}

export async function beginNativeGoogleSignIn(): Promise<NativeSignInResult> {
  const redirectUrl = makeRedirectUri();

  let authorizationUrl: string | undefined;
  try {
    const response = await fetch(`${getApiBaseUrl()}/auth/sign-in/social`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'google',
        callbackURL: redirectUrl,
        errorCallbackURL: `${redirectUrl}?auth=error`,
      }),
    });
    if (!response.ok) return 'error';
    const payload = (await response.json()) as { url?: string };
    authorizationUrl = payload.url;
  } catch {
    return 'error';
  }
  if (!authorizationUrl) return 'error';

  const result = await WebBrowser.openAuthSessionAsync(authorizationUrl, redirectUrl);
  if (result.type !== 'success') return result.type === 'cancel' ? 'cancelled' : 'error';
  if (result.url.includes('auth=error')) return 'error';

  try {
    const profile = await http.get<ProfileSnapshot>('/auth/me');
    await authAdapter.setSession({ profile });
    return 'signed-in';
  } catch {
    return 'error';
  }
}
