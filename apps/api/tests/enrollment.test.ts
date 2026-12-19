import { describe, expect, test } from 'bun:test';
import type { ClassRoom, Semester } from 'app-shared';
import { Hono } from 'hono';
import type { AppEnv } from '../core/http/app-env';
import { registerErrorHandler } from '../errors/error-handler';
import {
  classAccessMiddleware,
  configureGuestClassResolver,
  ENROLLMENT_CODE_HEADER,
} from '../middleware/class-access';
import { EnrollmentAppService } from '../modules/enrollment/application/enrollment.app.service';
import {
  type EnrollmentCodeRow,
  type EnrollmentRepository,
  normalizeEnrollmentCode,
  type ResolvedEnrollmentCode,
} from '../modules/enrollment/infrastructure/enrollment.repository';

const SEMESTER_ID = '11111111-1111-4111-8111-111111111111';
const CLASS_ID = '22222222-2222-4222-8222-222222222222';

const classroom: ClassRoom = {
  id: CLASS_ID,
  code: 'class-9',
  name: 'Class 9',
  semesterId: SEMESTER_ID,
  isActive: true,
};
const semester: Semester = {
  id: SEMESTER_ID,
  code: 'fall',
  name: 'Fall 2026',
  startsOn: null,
  endsOn: null,
  isActive: true,
};

function row(overrides: Partial<EnrollmentCodeRow> = {}): EnrollmentCodeRow {
  return {
    id: '33333333-3333-4333-8333-333333333333',
    class_id: CLASS_ID,
    code: 'GQ-AAAA-BBBB',
    code_normalized: 'GQAAAABBBB',
    label: '',
    is_active: true,
    expires_at: null,
    max_uses: null,
    use_count: 0,
    created_by: null,
    created_at: '2026-01-01T00:00:00.000Z',
    last_used_at: null,
    ...overrides,
  };
}

interface FakeCalls {
  consumed: string[];
  created: Array<{ code: string }>;
  updated: Array<{ id: string; patch: Record<string, unknown> }>;
  deleted: string[];
}

function fakeRepository(initial: EnrollmentCodeRow = row()) {
  const calls: FakeCalls = { consumed: [], created: [], updated: [], deleted: [] };
  let current = initial;

  const repository = {
    async list() {
      return [current];
    },
    async contextNames() {
      return {
        classes: new Map([[CLASS_ID, classroom.name]]),
        semesters: new Map([[SEMESTER_ID, semester.name]]),
        classSemesters: new Map([[CLASS_ID, SEMESTER_ID]]),
      };
    },
    async findClass(id: string) {
      return id === CLASS_ID ? classroom : null;
    },
    async findSemester(id: string) {
      return id === SEMESTER_ID ? semester : null;
    },
    async findByCode(code: string): Promise<ResolvedEnrollmentCode | null> {
      const normalized = normalizeEnrollmentCode(code);
      if (normalized !== current.code_normalized) return null;
      return { row: current, classroom, semester };
    },
    async findById(id: string) {
      return id === current.id ? current : null;
    },
    async create(input: {
      code: string;
      classId: string;
      label: string;
      expiresAt: string | null;
      maxUses: number | null;
    }) {
      calls.created.push({ code: input.code });
      current = row({
        code: input.code.toUpperCase(),
        code_normalized: normalizeEnrollmentCode(input.code),
        label: input.label,
        expires_at: input.expiresAt,
        max_uses: input.maxUses,
      });
      return current;
    },
    async update(id: string, patch: Record<string, unknown>) {
      calls.updated.push({ id, patch });
      current = {
        ...current,
        ...(patch.label !== undefined ? { label: String(patch.label) } : {}),
        ...(patch.isActive !== undefined ? { is_active: Boolean(patch.isActive) } : {}),
        ...(patch.expiresAt !== undefined ? { expires_at: patch.expiresAt as string | null } : {}),
        ...(patch.maxUses !== undefined ? { max_uses: patch.maxUses as number | null } : {}),
      };
      return current;
    },
    async delete(id: string) {
      calls.deleted.push(id);
    },
    async consume(id: string) {
      calls.consumed.push(id);
      if (!current.is_active) return false;
      if (current.expires_at && Date.parse(current.expires_at) <= Date.now()) return false;
      if (current.max_uses != null && current.use_count >= current.max_uses) return false;
      current = { ...current, use_count: current.use_count + 1 };
      return true;
    },
  } as unknown as EnrollmentRepository;

  return { repository, calls, current: () => current };
}

describe('enrollment codes', () => {
  test('verification accepts spacing and dashes, returns class info, and consumes one use', async () => {
    const { repository, calls } = fakeRepository();
    const service = new EnrollmentAppService(repository);

    const access = await service.verify('  gq aaaa bbbb ');
    expect(access.class.id).toBe(CLASS_ID);
    expect(access.class.name).toBe('Class 9');
    expect(access.semester?.name).toBe('Fall 2026');
    expect(calls.consumed).toEqual([row().id]);
    // The public result never echoes the secret code.
    expect(JSON.stringify(access)).not.toContain('GQ-AAAA-BBBB');
  });

  test('content authorization re-validates the code without consuming it', async () => {
    const { repository, calls } = fakeRepository();
    const service = new EnrollmentAppService(repository);

    const access = await service.resolveGuestAccess('GQAAAABBBB');
    expect(access.class.id).toBe(CLASS_ID);
    expect(calls.consumed).toEqual([]);
  });

  test('expired, deactivated, and exhausted codes all fail with the same message', async () => {
    const cases = [
      row({ expires_at: '2020-01-01T00:00:00.000Z' }),
      row({ is_active: false }),
      row({ max_uses: 2, use_count: 2 }),
    ];

    for (const code of cases) {
      const { repository } = fakeRepository(code);
      const service = new EnrollmentAppService(repository);
      await expect(service.verify('GQAAAABBBB')).rejects.toThrow(
        'That class enrollment code is not valid, has expired, or has reached its usage limit.',
      );
      // Revoked and expired codes also stop content reads.
      if (!code.is_active || code.expires_at) {
        await expect(service.resolveGuestAccess('GQAAAABBBB')).rejects.toThrow(
          'That class enrollment code is not valid, has expired, or has reached its usage limit.',
        );
      }
    }
  });

  test('an exhausted code still serves students who verified before the cap', async () => {
    const { repository } = fakeRepository(row({ max_uses: 30, use_count: 30 }));
    const service = new EnrollmentAppService(repository);

    await expect(service.verify('GQAAAABBBB')).rejects.toThrow('not valid');
    const access = await service.resolveGuestAccess('GQAAAABBBB');
    expect(access.class.id).toBe(CLASS_ID);
    expect(access.enrollmentCodeId).toBe(row().id);
  });

  test('short or unknown codes are rejected before any lookup', async () => {
    const { repository, calls } = fakeRepository();
    const service = new EnrollmentAppService(repository);

    await expect(service.verify('abc')).rejects.toThrow('not valid');
    await expect(service.verify('GQ-ZZZZ-ZZZZ')).rejects.toThrow('not valid');
    expect(calls.consumed).toEqual([]);
  });

  test('a signed-in student joins with a code and consumes one use', async () => {
    const { repository, calls } = fakeRepository();
    const enrolled: Array<{ userId: string; classId: string; semesterId: string }> = [];
    const service = new EnrollmentAppService(repository, async (input) => {
      enrolled.push(input);
    });

    const access = await service.joinClass('user-1', 'gq aaaa bbbb');

    expect(access.class.id).toBe(CLASS_ID);
    expect(enrolled).toEqual([{ userId: 'user-1', classId: CLASS_ID, semesterId: SEMESTER_ID }]);
    expect(calls.consumed).toEqual([row().id]);
  });

  test('a signed-in student cannot join with an exhausted or revoked code', async () => {
    for (const initial of [row({ max_uses: 1, use_count: 1 }), row({ is_active: false })]) {
      const { repository, calls } = fakeRepository(initial);
      let enrolled = false;
      const service = new EnrollmentAppService(repository, async () => {
        enrolled = true;
      });
      await expect(service.joinClass('user-1', 'GQ-AAAA-BBBB')).rejects.toThrow('not valid');
      expect(enrolled).toBe(false);
      expect(calls.consumed).toEqual([]);
    }
  });

  test('generated codes are unique-shaped and bound to the requested class', async () => {
    const { repository, calls } = fakeRepository();
    const service = new EnrollmentAppService(repository);

    const created = await service.create('admin-id', {
      classId: CLASS_ID,
      label: 'Section A',
      expiresAt: null,
      maxUses: 25,
    });

    expect(calls.created).toHaveLength(1);
    expect(calls.created[0]?.code).toMatch(/^GQ-[23456789A-HJ-NP-Z]{4}-[23456789A-HJ-NP-Z]{4}$/);
    expect(created.classId).toBe(CLASS_ID);
    expect(created.remainingUses).toBe(25);
    expect(created.className).toBe('Class 9');
  });

  test('a custom code must be unique and cannot set a limit below current usage', async () => {
    const { repository } = fakeRepository(row({ use_count: 5, max_uses: 10 }));
    const service = new EnrollmentAppService(repository);

    await expect(service.update(row().id, { maxUses: 3 })).rejects.toThrow(
      'already been used 5 times',
    );

    const updated = await service.update(row().id, { isActive: false });
    expect(updated.isActive).toBe(false);
  });

  test('deleting an unknown code is a 404, not a silent success', async () => {
    const { repository } = fakeRepository();
    const service = new EnrollmentAppService(repository);
    await expect(service.delete('44444444-4444-4444-8444-444444444444')).rejects.toThrow(
      'Enrollment code not found.',
    );
  });
});

describe('guest class access middleware', () => {
  function app() {
    const routes = new Hono<AppEnv>();
    routes.use('*', classAccessMiddleware);
    routes.get('/content', (c) =>
      c.json({
        classId: c.get('profile').classId,
        guest: Boolean(c.get('guestAccess')),
      }),
    );
    registerErrorHandler(routes as unknown as Hono);
    return routes;
  }

  test('a verified code establishes class scope; a class id header does not', async () => {
    configureGuestClassResolver(async (code) =>
      code === 'GQAAAABBBB'
        ? {
            enrollmentCodeId: row().id,
            classId: CLASS_ID,
            semesterId: SEMESTER_ID,
          }
        : null,
    );

    const withCode = await app().request('/content', {
      headers: { [ENROLLMENT_CODE_HEADER]: 'GQAAAABBBB' },
    });
    expect(withCode.status).toBe(200);
    expect(await withCode.json()).toEqual({ classId: CLASS_ID, guest: true });

    const forgedClassId = await app().request(`/content?classId=${CLASS_ID}`);
    expect(forgedClassId.status).toBe(403);
  });

  test('an invalid or revoked code is refused with a specific error code', async () => {
    configureGuestClassResolver(async () => null);
    const response = await app().request('/content', {
      headers: { [ENROLLMENT_CODE_HEADER]: 'GQ-OLD1-CODE' },
    });
    expect(response.status).toBe(403);
    const body = (await response.json()) as { error?: { code?: string } };
    expect(body.error?.code).toBe('ENROLLMENT_CODE_INVALID');
  });

  test('a signed-in student without a class is still asked to select one', async () => {
    const routes = new Hono<AppEnv>();
    routes.use('*', async (c, next) => {
      c.set('profile', {
        id: 'student',
        email: 'student@example.com',
        fullName: 'Student',
        role: 'student',
        createdAt: '2026-01-01T00:00:00.000Z',
        classId: null,
      });
      await next();
    });
    routes.use('*', classAccessMiddleware);
    routes.get('/content', (c) => c.json({ ok: true }));
    registerErrorHandler(routes as unknown as Hono);

    expect((await routes.request('/content')).status).toBe(403);
  });
});
