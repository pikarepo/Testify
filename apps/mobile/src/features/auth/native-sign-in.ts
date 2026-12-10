import type { ProfileSnapshot } from 'app-domain';
import { authAdapter, getApiBaseUrl, HttpError, http } from 'app-frontend';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';

WebBrowser.maybeCompleteAuthSession();

/**
 * Native Google sign-in.
 *
 * The server's `/auth/google` endpoint starts the Better Auth Google flow with
 * our app scheme as the final callback. Google returns to the API, which sets
 * the session cookie and redirects to `goquiz://auth/callback`; the API also
 * appends a one-time handoff code so the app can exchange it for a bearer
 * token (the app cannot read the browser's cookie jar). `/auth/me` then works
 * like it does on web. No long-lived token ever touches the browser.
 */

export type NativeSignInResult =
  | { status: 'signed-in'; profile: ProfileSnapshot }
  | { status: 'cancelled' }
  | { status: 'error'; message: string };

export function makeRedirectUri(): string {
  return Linking.createURL('auth/callback');
}

function messageFor(error: unknown): string {
  if (error instanceof HttpError) {
    if (error.status === 404) {
      return 'The server does not support mobile sign-in yet. The API deployment needs updating.';
    }
    return error.message || 'Google sign-in could not be completed. Please try again.';
  }
  if (error instanceof Error && error.message) return error.message;
  return 'Google sign-in could not be completed. Check your connection and try again.';
}

export async function beginNativeGoogleSignIn(): Promise<NativeSignInResult> {
  const redirectUrl = makeRedirectUri();
  // Open our API endpoint directly in the system browser. The API starts the
  // Better Auth Google flow and eventually redirects back to the goquiz:// deep
  // link with a one-time handoff code (see API auth callback wrapper).
  const startUrl = `${getApiBaseUrl()}/auth/google?callbackURL=${encodeURIComponent(redirectUrl)}`;

  let result: WebBrowser.WebBrowserAuthSessionResult;
  try {
    result = await WebBrowser.openAuthSessionAsync(startUrl, redirectUrl);
  } catch (error) {
    return { status: 'error', message: messageFor(error) };
  }

  if (result.type === 'cancel' || result.type === 'dismiss') return { status: 'cancelled' };
  if (result.type !== 'success') {
    return { status: 'error', message: messageFor(undefined) };
  }
  if (result.url.includes('auth=error')) {
    return { status: 'error', message: 'Google sign-in was rejected. Please try again.' };
  }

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
      return { status: 'signed-in', profile: exchanged.profile };
    }

    // Fallback: if cookies are shared (some environments), confirm directly.
    const profile = await http.get<ProfileSnapshot>('/auth/me');
    await authAdapter.setSession({ profile });
    return { status: 'signed-in', profile };
  } catch (error) {
    return { status: 'error', message: messageFor(error) };
  }
}
