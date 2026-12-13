import { describe, expect, test } from 'bun:test';
import { BadRequestError } from '../errors/app-error';
import { ProfileAggregate } from '../modules/profile/profile.aggregate';

const ADMIN = '11111111-1111-4111-8111-111111111111';
const STUDENT = '22222222-2222-4222-8222-222222222222';

function newProfile(role: 'student' | 'admin' = 'student'): ProfileAggregate {
  return ProfileAggregate.create({
    id: STUDENT,
    email: ' Student@Example.COM ',
    fullName: 'Ada Lovelace',
    role,
  });
}

describe('ProfileAggregate', () => {
  test('create normalises the identity and starts with no lifecycle markers', () => {
    const profile = newProfile();
    const read = profile.toReadModel();

    expect(profile.email.normalized).toBe('student@example.com');
    expect(profile.name.fullName).toBe('Ada Lovelace');
    expect(profile.role.role.value).toBe('student');
    expect(read.isBlocked).toBe(false);
    expect(read.isBanned).toBe(false);
    expect(read.isDeleted).toBe(false);
    expect(read.classId).toBeNull();
  });

  test('block records the actor and raises one event', () => {
    const profile = newProfile();
    profile.blockUser(ADMIN, 'Repeated cheating');

    expect(profile.block.isBlocked).toBe(true);
    expect(profile.block.blockedBy).toBe(ADMIN);
    expect(profile.toReadModel().blockedBy).toBe(ADMIN);
    expect(profile.pullEvents().map((event) => event.type)).toEqual(['profile.blocked']);
  });

  test('an admin cannot be blocked, banned, or deleted', () => {
    const profile = newProfile('admin');

    expect(() => profile.blockUser(ADMIN)).toThrow(BadRequestError);
    expect(() => profile.banUser(ADMIN, 3)).toThrow(BadRequestError);
    expect(() => profile.deleteUser(ADMIN)).toThrow(BadRequestError);
  });

  test('a profile cannot block or ban itself', () => {
    const profile = newProfile();

    expect(() => profile.blockUser(STUDENT)).toThrow(BadRequestError);
    expect(() => profile.banUser(STUDENT, 3)).toThrow(BadRequestError);
  });

  test('ban, extend, shorten, and unban keep the end date consistent', () => {
    const profile = newProfile();
    profile.banUser(ADMIN, 10, 'Cheating');

    expect(profile.ban.isBan).toBe(true);
    const firstEnd = profile.ban.until?.getTime() ?? 0;

    profile.extendBan(ADMIN, 2);
    expect(profile.ban.until?.getTime()).toBe(firstEnd + 2 * 24 * 60 * 60 * 1000);

    profile.shortenBan(ADMIN, 1);
    expect(profile.ban.until?.getTime()).toBe(firstEnd + 24 * 60 * 60 * 1000);

    profile.unbanUser(ADMIN);
    expect(profile.ban.isBan).toBe(false);
    expect(profile.pullEvents().map((event) => event.type)).toEqual([
      'profile.banned',
      'profile.ban-extended',
      'profile.ban-shortened',
      'profile.ban-lifted',
    ]);
  });

  test('a blocked profile cannot log in', () => {
    const profile = newProfile();
    profile.blockUser(ADMIN);

    expect(() => profile.login()).toThrow(BadRequestError);
  });

  test('login stamps the last login time', () => {
    const profile = newProfile();
    profile.login();

    expect(profile.lastLogin).not.toBeNull();
    expect(profile.toReadModel().lastLogin).not.toBeNull();
  });

  test('delete is soft and recover clears the marker', () => {
    const profile = newProfile();
    profile.deleteUser(ADMIN, 'Spam');

    expect(profile.deleted.isDeleted).toBe(true);
    expect(() => profile.deleteUser(ADMIN)).toThrow(BadRequestError);

    profile.recoverUser(ADMIN);
    expect(profile.deleted.isDeleted).toBe(false);
  });

  test('assignRole rejects the current role and records the new one', () => {
    const profile = newProfile();

    expect(() => profile.assignRole('student', ADMIN, 'Same role')).toThrow(BadRequestError);

    profile.assignRole('admin', ADMIN, 'Needs admin access');
    expect(profile.role.role.value).toBe('admin');
    expect(profile.role.isAdmin).toBe(true);
    expect(profile.role.performedBy).toBe(ADMIN);
  });

  test('a classroom can only be set once', () => {
    const profile = newProfile();
    const classId = '33333333-3333-4333-8333-333333333333';
    const semesterId = '44444444-4444-4444-8444-444444444444';

    profile.assignClassroom(classId, semesterId);
    expect(profile.toReadModel().classId).toBe(classId);

    expect(() => profile.assignClassroom(classId, semesterId)).toThrow(BadRequestError);
  });

  test('rehydrate keeps stored state without re-running create rules', () => {
    const created = newProfile();
    const read = created.toReadModel();

    const restored = ProfileAggregate.rehydrate(
      created.ban,
      created.block,
      created.classId,
      created.createdAt,
      created.deleted,
      created.email,
      created.id,
      created.lastLogin,
      created.name,
      created.role,
      created.semesterId,
      created.version,
    );

    expect(restored.toReadModel()).toEqual(read);
  });
});
