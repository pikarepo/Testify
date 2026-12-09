'use client';

import { useAuthStatus, useLogout, useMe } from 'app-frontend/auth';

/**
 * Server-safe signed-in flag. Hydration uses the server snapshot (false), then
 * the browser session is applied on the first post-hydration render.
 */
export function useSignedIn(): boolean {
  return useAuthStatus();
}

/** Reactive auth state for nav bars: stays in sync after OAuth and sign-out. */
export function useAuthView() {
  const signedIn = useSignedIn();
  const { data: profile } = useMe();
  const logout = useLogout();

  // Stay on the current page: the nav and client views update from the auth
  // event, so there is no need to bounce through a login screen.
  const signOut = () => logout.mutate();

  return {
    signedIn,
    profile,
    signOut,
    signingOut: logout.isPending,
  };
}
