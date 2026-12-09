import { Redirect } from 'expo-router';

/**
 * OAuth deep-link target (`goquiz://auth/callback`). The actual session
 * exchange happens in the sign-in screen via `WebBrowser.openAuthSessionAsync`;
 * this route exists so the link always resolves inside the app.
 */
export default function AuthCallbackRoute() {
  return <Redirect href="/" />;
}
