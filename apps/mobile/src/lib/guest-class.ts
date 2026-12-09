import { storageAdapter } from 'app-frontend';
import type { VerifiedClassAccess } from 'app-shared';

const GUEST_CLASS_KEY = 'go-quiz:guest-class';

/**
 * A verified guest class. The enrollment code is kept because the backend
 * re-verifies it on every class-scoped read; it is proof of class access, not
 * an identity.
 */
export interface GuestClass {
  classId: string;
  className: string;
  classCode: string;
  semesterId: string;
  semesterName: string;
  enrollmentCode: string;
  enrollmentCodeId: string;
  verifiedAt: string;
}

const listeners = new Set<() => void>();

/**
 * Cached so `useSyncExternalStore` returns a stable reference between writes.
 * Storage is only re-read when the record is invalidated.
 */
let cached: GuestClass | null = null;
let loaded = false;

function isGuestClass(value: unknown): value is GuestClass {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.classId === 'string' &&
    typeof row.className === 'string' &&
    typeof row.enrollmentCode === 'string'
  );
}

function load(): GuestClass | null {
  const raw = storageAdapter.getItem(GUEST_CLASS_KEY);
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isGuestClass(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function emit(): void {
  for (const listener of listeners) listener();
}

/** Stable snapshot for `useSyncExternalStore`. */
export function getGuestClassSnapshot(): GuestClass | null {
  if (!loaded) {
    cached = load();
    loaded = true;
  }
  return cached;
}

export function readGuestClass(): GuestClass | null {
  return getGuestClassSnapshot();
}

export function saveGuestClass(value: GuestClass): void {
  cached = value;
  loaded = true;
  storageAdapter.setItem(GUEST_CLASS_KEY, JSON.stringify(value));
  emit();
}

export function clearGuestClass(): void {
  cached = null;
  loaded = true;
  storageAdapter.removeItem(GUEST_CLASS_KEY);
  emit();
}

export function subscribeGuestClass(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Maps a verified enrollment response onto the persisted guest record. */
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
