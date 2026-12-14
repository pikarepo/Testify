'use client';

import type { ProfileSnapshot } from 'app-domain';
import { useAuthState } from 'app-frontend';
import type { Id, VerifiedClassAccess } from 'app-shared';
import { useMemo, useSyncExternalStore } from 'react';

const subscribeHydration = () => () => {};
const hydrationSnapshot = () => true;
const hydrationServerSnapshot = () => false;

/**
 * One durable record of a verified guest class. It contains the enrollment
 * code because the backend re-verifies that code on every class-scoped read;
 * the code is never trusted as an identity, only as proof of class access.
 */
export interface GuestClass {
  classId: Id;
  className: string;
  classCode: string;
  semesterId: Id;
  semesterName: string;
  enrollmentCode: string;
  enrollmentCodeId: Id;
  verifiedAt: string;
}

const GUEST_CLASS_KEY = 'go-quiz:guest-class';
export const GUEST_CLASS_CHANGED_EVENT = 'go-quiz:guest-class-changed';

function isGuestClass(value: unknown): value is GuestClass {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.classId === 'string' &&
    typeof row.className === 'string' &&
    typeof row.enrollmentCode === 'string'
  );
}

function rawGuestClass(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(GUEST_CLASS_KEY);
  } catch {
    return null;
  }
}

export function readGuestClass(): GuestClass | null {
  const raw = rawGuestClass();
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return isGuestClass(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function guestClassFromAccess(
  access: VerifiedClassAccess,
  enrollmentCode: string,
): GuestClass {
  return {
    classId: access.class.id,
    className: access.class.name,
    classCode: access.class.code,
    semesterId: access.class.semesterId,
    semesterName: access.semester?.name ?? '',
    enrollmentCode: enrollmentCode.trim().toUpperCase(),
    enrollmentCodeId: access.enrollmentCodeId,
    verifiedAt: access.verifiedAt,
  };
}

function emitGuestClassChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(GUEST_CLASS_CHANGED_EVENT));
  }
}

export function saveGuestClass(value: GuestClass): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(GUEST_CLASS_KEY, JSON.stringify(value));
  } catch {
    // Storage may be blocked; the class gate will simply ask again.
  }
  emitGuestClassChanged();
}

export function clearGuestClass(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(GUEST_CLASS_KEY);
  } catch {
    // Nothing to clear.
  }
  emitGuestClassChanged();
}

export function subscribeGuestClass(onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(GUEST_CLASS_CHANGED_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(GUEST_CLASS_CHANGED_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

export function useGuestClass(): GuestClass | null {
  const raw = useSyncExternalStore(
    subscribeGuestClass,
    () => rawGuestClass() ?? '',
    () => '',
  );
  return useMemo(() => {
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      return isGuestClass(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }, [raw]);
}

export type StudentMode = 'guest' | 'student' | 'admin' | 'loading';

export interface StudentAccess {
  mode: StudentMode;
  signedIn: boolean;
  isGuest: boolean;
  isAdmin: boolean;
  /** True while auth/profile bootstrap is unresolved; do not show class-code gates. */
  loading: boolean;
  profile: ProfileSnapshot | undefined;
  guestClass: GuestClass | null;
  /** Effective class: account class when signed in, verified local class otherwise. */
  classId: Id | null;
  className: string | null;
  /** Sent to the API with every guest request; null when signed in. */
  enrollmentCode: string | null;
  hasClass: boolean;
  needsClass: boolean;
}

/**
 * The single decision point for guest vs account mode. Pages and the workspace
 * scope consume this instead of checking auth or storage individually.
 */
export function useStudentAccess(): StudentAccess {
  const hydrated = useSyncExternalStore(
    subscribeHydration,
    hydrationSnapshot,
    hydrationServerSnapshot,
  );
  const { status: authStatus, profile } = useAuthState();
  const guestClass = useGuestClass();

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
    enrollmentCode: null,
    hasClass: false,
    needsClass: false,
  };

  // First client paint must match the server snapshot. A session that is still
  // unresolved (or whose check failed) is not a guest: showing the class gate
  // there would claim the viewer is signed out when we simply do not know yet.
  if (!hydrated || authStatus === 'initializing' || authStatus === 'error') {
    return unresolved;
  }

  if (authStatus === 'unauthenticated') {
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
      enrollmentCode: guestClass?.enrollmentCode ?? null,
      hasClass: Boolean(guestClass),
      needsClass: !guestClass,
    };
  }

  // `authenticated` means the server returned a profile; guard defensively so
  // a missing profile is a loading state, never a fake signed-in user.
  if (!profile) return unresolved;

  const isAdmin = profile.role === 'admin';
  const mode: StudentMode = isAdmin ? 'admin' : 'student';

  return {
    mode,
    signedIn: true,
    isGuest: false,
    isAdmin,
    loading: false,
    profile,
    guestClass,
    classId: profile.classId ?? null,
    className: null,
    enrollmentCode: null,
    hasClass: isAdmin || Boolean(profile.classId),
    needsClass: !isAdmin && !profile.classId,
  };
}
