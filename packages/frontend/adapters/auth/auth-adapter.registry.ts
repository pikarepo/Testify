import type { AuthAdapter } from './auth-adapter.interface';
import { createWebAuthAdapter } from './auth-adapter.web';

let active: AuthAdapter = createWebAuthAdapter();

/** Swap profile caching (cookies, native secure storage, tests) without touching hooks. */
export function configureAuthAdapter(adapter: AuthAdapter): void {
  active = adapter;
}

/** Stable facade imported by the HTTP client. */
export const authAdapter: AuthAdapter = {
  isSignedIn: () => active.isSignedIn(),
  getProfile: () => active.getProfile(),
  setSession: (payload) => active.setSession(payload),
  updateProfile: (profile) => active.updateProfile(profile),
  clear: () => active.clear(),
};
