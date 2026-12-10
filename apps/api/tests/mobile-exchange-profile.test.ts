import { describe, expect, test } from 'bun:test';
import type { IProfileRepository, ProfileSnapshot } from 'app-domain';
import { AuthAppService } from '../modules/auth/application/auth.app.service';

function fakeRepo(seed: ProfileSnapshot | null): {
  repo: IProfileRepository;
  created: Array<{ id: string; email: string }>;
} {
  const created: Array<{ id: string; email: string }> = [];
  let current = seed;
  const repo = {
    async create(input: { id: string; email: string; fullName: string; role: 'student' }) {
      created.push({ id: input.id, email: input.email });
      current = {
        id: input.id,
        email: input.email,
        fullName: input.fullName,
        role: input.role,
        createdAt: '2026-01-01T00:00:00.000Z',
      };
      return current;
    },
    async findById() {
      return current;
    },
    async findByEmail() {
      return null;
    },
    async listStudents() {
      return [];
    },
    async listAll() {
      return [];
    },
    async updateRole(id: string, role: 'admin' | 'student') {
      return current?.id === id ? { ...current, role } : null;
    },
    async setClassroomIfUnset() {
      return false;
    },
    async updateProfile() {
      return null;
    },
    async deleteById() {},
  } as unknown as IProfileRepository;
  return { repo, created };
}

describe('AuthAppService.ensureProfile (mobile Google exchange)', () => {
  test('creates the profile when the trigger never ran — no more 401 loop', async () => {
    const { repo, created } = fakeRepo(null);
    const service = new AuthAppService(repo);
    const profile = await service.ensureProfile('user-1', 'student@school.edu');
    expect(profile?.id).toBe('user-1');
    expect(profile?.role).toBe('student');
    expect(created).toHaveLength(1);
  });

  test('returns the existing profile without creating a duplicate', async () => {
    const existing: ProfileSnapshot = {
      id: 'user-2',
      email: 'a@b.edu',
      fullName: 'A B',
      role: 'student',
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    const { repo, created } = fakeRepo(existing);
    const service = new AuthAppService(repo);
    expect(await service.ensureProfile('user-2', 'a@b.edu')).toEqual(existing);
    expect(created).toHaveLength(0);
  });

  test('no email and no profile still resolves to null (caller 401s)', async () => {
    const { repo } = fakeRepo(null);
    const service = new AuthAppService(repo);
    expect(await service.ensureProfile('user-3', '')).toBeNull();
  });
});
