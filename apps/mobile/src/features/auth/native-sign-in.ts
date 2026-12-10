import type { ProfileSnapshot } from 'app-domain';
import { authAdapter, getApiBaseUrl, http } from 'app-frontend';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';

WebBrowser.maybeCompleteAuthSession();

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
  // Open our API endpoint directly in the system browser. The API starts the
  // Better Auth Google flow and eventually redirects back to the goquiz:// deep
  // link with a one-time handoff code (see API auth callback wrapper).
  const startUrl = `${getApiBaseUrl()}/auth/google?callbackURL=${encodeURIComponent(redirectUrl)}`;

  const result = await WebBrowser.openAuthSessionAsync(startUrl, redirectUrl);
  if (result.type !== 'success') return result.type === 'cancel' ? 'cancelled' : 'error';
  if (result.url.includes('auth=error')) return 'error';

  try {
    const returned = new URL(result.url);
    const handoff = returned.searchParams.get('handoff');
    if (handoff) {
      // Exchange one-time handoff code for a profile + bearer session token.
      const exchanged = await http.post<{ profile: ProfileSnapshot; sessionToken: string }>(
        '/auth/mobile/exchange',
        { code: handoff },
        { auth: false },
      );
      await authAdapter.setSession({
        profile: exchanged.profile,
        accessToken: exchanged.sessionToken,
      });
      return 'signed-in';
    }

    // Fallback: if cookies are shared (some environments), confirm directly.
    const profile = await http.get<ProfileSnapshot>('/auth/me');
    await authAdapter.setSession({ profile });
    return 'signed-in';
  } catch {
    return 'error';
  }
}
