'use client';

import { useAuthState, useLogout } from 'app-frontend/auth';

/**
 * Auth state for nav bars. `status` is explicit so an unresolved session is
 * never painted as a signed-out user.
 */
export function useAuthView() {
  const { status, profile } = useAuthState();
  const logout = useLogout();

  // Stay on the current page: the nav and client views update from the auth
  // event, so there is no need to bounce through a login screen.
  const signOut = () => logout.mutate();

  return {
    status,
    signedIn: status === 'authenticated',
    initializing: status === 'initializing',
    profile: profile ?? undefined,
    signOut,
    signingOut: logout.isPending,
  };
}

/** True only after the server confirms a session; false while unresolved. */
export function useSignedIn(): boolean {
  return useAuthState().status === 'authenticated';
}
