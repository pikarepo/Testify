import type { ProfileSnapshot } from 'app-domain';
import { useAuthState } from 'app-frontend';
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
  const { status, profile } = useAuthState();
  const guestClass = useSyncExternalStore(
    subscribeGuestClass,
    getGuestClassSnapshot,
    getGuestClassSnapshot,
  );

  return useMemo(() => {
    const unresolved: StudentAccess = {
      mode: 'loading',
      signedIn: false,
      isGuest: false,
      isAdmin: false,
      loading: true,
      profile: undefined,
      guestClass: null,
      classId: null,
      className: null,
      hasClass: false,
      needsClass: false,
    };

    // The session is unresolved (still checking or the check failed). Do not
    // present this as a guest: the class gate would claim the user is signed
    // out before the server has answered.
    if (status === 'initializing' || status === 'error') return unresolved;

    if (status === 'unauthenticated') {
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

    if (!profile) return unresolved;

    const isAdmin = profile.role === 'admin';

    return {
      mode: isAdmin ? 'admin' : 'student',
      signedIn: true,
      isGuest: false,
      isAdmin,
      loading: false,
      profile,
      guestClass,
      classId: profile.classId ?? null,
      className: null,
      hasClass: isAdmin || Boolean(profile.classId),
      needsClass: !isAdmin && !profile.classId,
    };
  }, [status, profile, guestClass]);
}
