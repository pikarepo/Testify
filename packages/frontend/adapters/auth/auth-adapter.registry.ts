import type { AuthAdapter } from './auth-adapter.interface';
import { createWebAuthAdapter } from './auth-adapter.web';

let active: AuthAdapter = createWebAuthAdapter();

/** Swap storage (cookies, native secure storage, tests) without touching hooks. */
export function configureAuthAdapter(adapter: AuthAdapter): void {
  active = adapter;
}

/** Stable facade imported by the HTTP client. */
export const authAdapter: AuthAdapter = {
  isSignedIn: () => active.isSignedIn(),
  getToken: () => active.getToken(),
  getRefreshToken: () => active.getRefreshToken(),
  getProfile: () => active.getProfile(),
  setSession: (payload) => active.setSession(payload),
  updateSession: (session) => active.updateSession(session),
  updateProfile: (profile) => active.updateProfile(profile),
  clear: () => active.clear(),
};
