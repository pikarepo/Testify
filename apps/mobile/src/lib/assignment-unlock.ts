/**
 * Verified assignment passwords live only in memory. They are scoped to the
 * current student/guest identity and are cleared whenever that identity changes
 * or the server rejects the password.
 */
let activeOwner = 'anonymous';
const unlockedPasswords = new Map<string, string>();

export interface AssignmentUnlockIdentity {
  profile?: { id?: string | null } | null;
  guestClass?: { enrollmentCode?: string | null } | null;
}

export function assignmentUnlockOwner(identity: AssignmentUnlockIdentity): string {
  if (identity.profile?.id) return `user:${identity.profile.id}`;
  if (identity.guestClass?.enrollmentCode) return `guest:${identity.guestClass.enrollmentCode}`;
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
