import type { AuthAdapter } from './auth-adapter.interface';
import { createWebAuthAdapter } from './auth-adapter.web';

let active: AuthAdapter = createWebAuthAdapter();

/** Swap profile caching (cookies, native secure storage, tests) without touching hooks. */
export function configureAuthAdapter(adapter: AuthAdapter): void {
  active = adapter;
}

/**
 * Stable facade imported by the HTTP client.
 *
 * `getAccessToken` must be forwarded explicitly: the HTTP client reads it off
 * this object to attach `Authorization: Bearer …` on native, where the Google
 * sign-in browser's cookies are not available to the app's own fetch. When the
 * facade omitted it, the token was stored but never sent, so the first
 * `/auth/me` after sign-in returned 401 and cleared the session.
 */
export const authAdapter: AuthAdapter = {
  isSignedIn: () => active.isSignedIn(),
  getProfile: () => active.getProfile(),
  getAccessToken: () => (active.getAccessToken ? active.getAccessToken() : Promise.resolve(null)),
  setSession: (payload) => active.setSession(payload),
  updateProfile: (profile) => active.updateProfile(profile),
  clear: () => active.clear(),
};
