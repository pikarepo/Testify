import type { ProfileSnapshot } from 'app-domain';
import {
  AUTH_QUERY_KEY,
  authAdapter,
  clearUserScopedQueries,
  getApiBaseUrl,
  HttpError,
  http,
  queryClient,
} from 'app-frontend';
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

/**
 * Single-flight handoff exchange. The handoff code is one-time, and after a
 * background browser hop (e.g. Chrome tab -> API callback -> goquiz:// deep
 * link) `openAuthSessionAsync` and the `auth/callback` route can receive the
 * SAME returned URL. Both calling `exchangeHandoff()` would race: the first
 * consumes the code, the second gets a 401 and used to wipe the freshly stored
 * session - the sign-in loop/crash the user had to retry many times for.
 * Dedupe on the code itself: same code -> same in-flight promise; a code that
 * already succeeded is never re-exchanged; a failed attempt is forgotten so a
 * deliberate retry can run again.
 */
let pendingExchange: { code: string; promise: Promise<NativeSignInResult> } | null = null;
const completedCodes = new Map<string, ProfileSnapshot>();

export function exchangeHandoff(code: string): Promise<NativeSignInResult> {
  // A duplicate delivery of an already-exchanged code is not a failure: the
  // session is live, so report the stored profile instead of an error that the
  // callback screen would render as "Sign-in could not be completed".
  const completedProfile = completedCodes.get(code);
  if (completedProfile) return Promise.resolve({ status: 'signed-in', profile: completedProfile });
  if (pendingExchange?.code === code) return pendingExchange.promise;
  const promise = (async (): Promise<NativeSignInResult> => {
    try {
      const exchanged = await http.post<{ profile: ProfileSnapshot; sessionToken: string }>(
        '/auth/mobile/exchange',
        { code },
        { auth: false },
      );
      // Seed the query cache BEFORE setSession() emits auth-changed so
      // useStudentAccess() never observes signedIn=true with profile=undefined.
      clearUserScopedQueries(queryClient, { preserveCurrentProfile: true });
      queryClient.setQueryData([...AUTH_QUERY_KEY, 'me'], exchanged.profile);
      await authAdapter.setSession({
        profile: exchanged.profile,
        accessToken: exchanged.sessionToken,
      });
      completedCodes.set(code, exchanged.profile);
      return { status: 'signed-in', profile: exchanged.profile };
    } catch (error) {
      return { status: 'error', message: messageFor(error) };
    } finally {
      if (pendingExchange?.code === code) pendingExchange = null;
    }
  })();
  pendingExchange = { code, promise };
  return promise;
}

/** Parses a `goquiz://auth/callback?…` or `exp://…/--/auth/callback?…` URL; returns null for anything else. */
export function parseAuthCallbackUrl(url: string): { handoff?: string; error?: string } | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'goquiz:' && parsed.protocol !== 'exp:') return null;
    // `new URL('goquiz://auth/callback')` puts `auth` in the host, not the
    // path. Accept both the host form and a path form so the real deep link
    // (and `Linking.createURL` variants) are recognised.
    const isAuthCallback =
      parsed.hostname === 'auth' ||
      parsed.pathname.startsWith('/auth') ||
      parsed.pathname.includes('/auth/');
    if (!isAuthCallback) return null;
    return {
      handoff: parsed.searchParams.get('handoff') ?? undefined,
      error: parsed.searchParams.get('auth') === 'error' ? 'error' : undefined,
    };
  } catch {
    return null;
  }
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

  if (result.type === 'cancel' || result.type === 'dismiss') {
    if (pendingExchange) return pendingExchange.promise;
    return { status: 'cancelled' };
  }
  if (result.type !== 'success') {
    return { status: 'error', message: messageFor(undefined) };
  }
  if (result.url.includes('auth=error')) {
    return { status: 'error', message: 'Google sign-in was rejected. Please try again.' };
  }

  try {
    const handoff = parseAuthCallbackUrl(result.url)?.handoff;
    if (handoff) return exchangeHandoff(handoff);
    // Fallback: if cookies are shared (some environments), confirm directly.
    const profile = await http.get<ProfileSnapshot>('/auth/me');
    clearUserScopedQueries(queryClient, { preserveCurrentProfile: true });
    queryClient.setQueryData([...AUTH_QUERY_KEY, 'me'], profile);
    await authAdapter.setSession({ profile });
    return { status: 'signed-in', profile };
  } catch (error) {
    return { status: 'error', message: messageFor(error) };
  }
}
