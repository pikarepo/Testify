import { beforeEach, describe, expect, test } from 'bun:test';
import {
  assignmentUnlockOwner,
  clearAllAssignmentPasswords,
  clearAssignmentPassword,
  getAssignmentPassword,
  storeAssignmentPassword,
} from './assignment-unlock';

describe('assignmentUnlockOwner', () => {
  test('scopes a signed-in student by profile id', () => {
    expect(assignmentUnlockOwner({ profile: { id: 'student-1' }, guestClass: null })).toBe(
      'user:student-1',
    );
  });

  test('scopes a guest by enrollment code and falls back to anonymous', () => {
    expect(
      assignmentUnlockOwner({
        profile: undefined,
        guestClass: { enrollmentCode: 'GQ-XXXX-XXXX' },
      }),
    ).toBe('guest:GQ-XXXX-XXXX');
    expect(assignmentUnlockOwner({})).toBe('anonymous');
  });
});

describe('assignment password store', () => {
  beforeEach(() => {
    clearAllAssignmentPasswords();
  });

  test('stores, returns and clears a password for its owner', () => {
    storeAssignmentPassword('user:student-1', 'assignment-1', 'secret');
    expect(getAssignmentPassword('user:student-1', 'assignment-1')).toBe('secret');

    clearAssignmentPassword('user:student-1', 'assignment-1');
    expect(getAssignmentPassword('user:student-1', 'assignment-1')).toBeUndefined();
  });

  test('clears passwords when the student or guest identity changes', () => {
    storeAssignmentPassword('user:student-1', 'assignment-1', 'secret');
    storeAssignmentPassword('user:student-2', 'assignment-1', 'other');
    expect(getAssignmentPassword('user:student-1', 'assignment-1')).toBeUndefined();
    expect(getAssignmentPassword('user:student-2', 'assignment-1')).toBe('other');
  });
});
