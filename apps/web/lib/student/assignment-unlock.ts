import type { StudentAccess } from './access';

/**
 * Verified assignment passwords live only in memory. They are scoped to the
 * current student/guest identity and are cleared whenever that identity changes
 * or the server rejects the password.
 */
let activeOwner = 'anonymous';
const unlockedPasswords = new Map<string, string>();

export function assignmentUnlockOwner(
  access: Pick<StudentAccess, 'profile' | 'enrollmentCode'>,
): string {
  if (access.profile?.id) return `user:${access.profile.id}`;
  if (access.enrollmentCode) return `guest:${access.enrollmentCode}`;
  return 'anonymous';
}

function switchOwner(owner: string): void {
  if (owner === activeOwner) return;
  activeOwner = owner;
  unlockedPasswords.clear();
}

function passwordKey(owner: string, assignmentId: string): string {
  return `${owner}::${assignmentId}`;
}

export function storeAssignmentPassword(
  owner: string,
  assignmentId: string,
  password: string,
): void {
  switchOwner(owner);
  unlockedPasswords.set(passwordKey(owner, assignmentId), password);
}

export function getAssignmentPassword(owner: string, assignmentId: string): string | undefined {
  if (owner !== activeOwner) return undefined;
  return unlockedPasswords.get(passwordKey(owner, assignmentId));
}

export function clearAssignmentPassword(owner: string, assignmentId: string): void {
  switchOwner(owner);
  unlockedPasswords.delete(passwordKey(owner, assignmentId));
}

export function clearAllAssignmentPasswords(): void {
  unlockedPasswords.clear();
}
