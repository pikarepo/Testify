import type { ProfileSnapshot } from 'app-domain';
import { useAuthStatus, useMe } from 'app-frontend';
import type { Id } from 'app-shared';
import { useMemo, useSyncExternalStore } from 'react';
import { type GuestClass, getGuestClassSnapshot, subscribeGuestClass } from '@/lib/guest-class';

export type StudentMode = 'guest' | 'student' | 'admin' | 'loading';

export interface StudentAccess {
  mode: StudentMode;
  signedIn: boolean;
  isGuest: boolean;
  isAdmin: boolean;
  loading: boolean;
  profile: ProfileSnapshot | undefined;
  guestClass: GuestClass | null;
  classId: Id | null;
  className: string | null;
  hasClass: boolean;
  needsClass: boolean;
}

/**
 * Single decision point for "who is studying": a signed-in account or a
 * verified guest class on this device.
 *
 * There is no hydration step on native, so the mode resolves synchronously
 * except while `/auth/me` is still in flight for an existing session.
 */
export function useStudentAccess(): StudentAccess {
  const signedIn = useAuthStatus();
  const { data: profile, isPending, isFetching, isError } = useMe();
  const guestClass = useSyncExternalStore(
    subscribeGuestClass,
    getGuestClassSnapshot,
    getGuestClassSnapshot,
  );

  return useMemo(() => {
    if (!signedIn) {
      return {
        mode: 'guest',
        signedIn: false,
        isGuest: true,
        isAdmin: false,
        loading: false,
        profile: undefined,
        guestClass,
        classId: guestClass?.classId ?? null,
        className: guestClass?.className ?? null,
        hasClass: Boolean(guestClass),
        needsClass: !guestClass,
      };
    }

    const loading = !profile && (isPending || isFetching || !isError);
    const isAdmin = profile?.role === 'admin';

    return {
      mode: loading ? 'loading' : isAdmin ? 'admin' : 'student',
      signedIn: true,
      isGuest: false,
      isAdmin,
      loading,
      profile,
      guestClass,
      classId: profile?.classId ?? null,
      className: null,
      hasClass: isAdmin || Boolean(profile?.classId),
      needsClass: !isAdmin && !loading && Boolean(profile) && !profile?.classId,
    };
  }, [signedIn, profile, isPending, isFetching, isError, guestClass]);
}
