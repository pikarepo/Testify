import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import {
  apiBase,
  apiCall,
  apiHealthy,
  createUser,
  dbExec,
  dbQuery,
  deleteUser,
  integrationConfigured,
  unwrap,
} from './helpers/integration';
import { ensureAdminSession, seedCatalog } from './helpers/seed';

/**
 * HTTP-level regression tests for the database-hardening work.
 *
 * These call the real API against real PostgreSQL and check two things:
 *   1. every end point that was touched still answers with its normal shape;
 *   2. an injected value is stored or rejected as data, never run as SQL.
 *
 * Run with NODE_ENV=test so Better Auth's test helpers exist, and with the API
 * env file so DATABASE_URL is present:
 *   bun --env-file=apps/api/.env test apps/api/tests/api-regression.integration.test.ts
 */

let ready = false;
let adminCookie = '';
let studentCookie = '';
let studentId = '';
let chapterId = '';
let classId = '';
let semesterId = '';
let enrollmentCodeId = '';

const ORIGINAL_CHAPTER_TITLE = 'Mechanics';
const ORIGINAL_STUDENT_NAME = 'Regression Student';
const INJECTED_LABEL = "' or 1=1 --";

beforeAll(async () => {
  if (!integrationConfigured || !(await apiHealthy())) return;
  await seedCatalog();
  adminCookie = await ensureAdminSession();

  const classroom = await dbQuery<{ id: string; semester_id: string }>(
    'select id::text, semester_id::text from public.classes order by created_at limit 1',
  );
  const chapter = await dbQuery<{ id: string }>(
    "select id::text from public.chapters where title = 'Mechanics' limit 1",
  );
  classId = classroom[0]?.id ?? '';
  semesterId = classroom[0]?.semester_id ?? '';
  chapterId = chapter[0]?.id ?? '';
  if (!classId || !chapterId) return;

  const created = await createUser({
    email: `api-regression-${crypto.randomUUID()}@gmail.com`,
    role: 'student',
    fullName: ORIGINAL_STUDENT_NAME,
    classId,
    semesterId,
  });
  studentId = created.id;
  studentCookie = created.token;
  ready = true;
}, 120_000);

afterAll(async () => {
  if (!integrationConfigured) return;
  if (enrollmentCodeId) {
    await apiCall(`/api/admin/enrollment-codes/${enrollmentCodeId}`, {
      token: adminCookie,
      method: 'DELETE',
    }).catch(() => {});
  }
  if (chapterId) {
    await dbExec('update public.chapters set title = $2 where id = $1::uuid', [
      chapterId,
      ORIGINAL_CHAPTER_TITLE,
    ]).catch(() => 0);
  }
  if (studentId) await deleteUser(studentId).catch(() => {});
});

describe.skipIf(!integrationConfigured)('API regression after the SQL hardening', () => {
  test('catalog reads still answer for an authenticated admin', async () => {
    if (!ready) return;
    const semesters = await apiCall('/api/catalog/semesters', { token: adminCookie });
    expect(semesters.status).toBe(200);
    expect(Array.isArray(unwrap(semesters))).toBe(true);

    const classes = await apiCall('/api/catalog/classes', { token: adminCookie });
    expect(classes.status).toBe(200);
  });

  test('admin analytics overview and student list answer', async () => {
    if (!ready) return;
    const overview = await apiCall('/api/analytics/overview', { token: adminCookie });
    expect(overview.status).toBe(200);

    const students = await apiCall('/api/analytics/students?limit=5', { token: adminCookie });
    expect(students.status).toBe(200);
    // Paginated controllers answer { success, data: items, meta: {...} }.
    const meta = students.data.meta as { page: number; limit: number; total: number };
    expect(meta.page).toBe(1);
    expect(meta.limit).toBe(5);
    expect(Array.isArray(students.data.data)).toBe(true);
    expect(Number.isInteger(meta.total)).toBe(true);
  });

  test('the attempt ledger pages, and a page past the end keeps the total', async () => {
    if (!ready) return;
    const first = await apiCall('/api/analytics/attempts?page=1&limit=5', { token: adminCookie });
    expect(first.status).toBe(200);
    const meta = first.data.meta as { page: number; limit: number; total: number };
    expect(meta.page).toBe(1);
    expect(meta.limit).toBe(5);
    expect(Array.isArray(first.data.data)).toBe(true);
    expect(Number.isInteger(meta.total)).toBe(true);

    const beyond = await apiCall('/api/analytics/attempts?page=999&limit=5', {
      token: adminCookie,
    });
    expect(beyond.status).toBe(200);
    // A page past the end still reports the real total, not zero.
    expect(beyond.data.data).toEqual([]);
    expect((beyond.data.meta as { total: number }).total).toBe(meta.total);
  });

  test('the ledger rejects malformed ids, unknown statuses and bad pages', async () => {
    if (!ready) return;
    const badId = await apiCall('/api/analytics/attempts?studentId=not-a-uuid', {
      token: adminCookie,
    });
    expect(badId.status).toBe(400);
    expect(badId.data?.error?.code).toBe('VALIDATION_ERROR');

    const injectedStatus = await apiCall(
      `/api/analytics/attempts?status=${encodeURIComponent("' or 1=1 --")}`,
      { token: adminCookie },
    );
    expect(injectedStatus.status).toBe(400);

    const badPage = await apiCall('/api/analytics/attempts?page=0', { token: adminCookie });
    expect(badPage.status).toBe(400);
  });

  test('students cannot read the admin ledger', async () => {
    if (!ready) return;
    const res = await apiCall('/api/analytics/attempts', { token: studentCookie });
    expect(res.status).toBe(403);
  });

  test('the CSV export keeps its content type and header line', async () => {
    if (!ready) return;
    const response = await fetch(`${apiBase}/api/analytics/export.csv`, {
      headers: { Cookie: adminCookie, Origin: process.env.APP_URL ?? 'http://localhost:3000' },
    });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type') ?? '').toContain('text/csv');
    const body = await response.text();
    expect(body.split('\n')[0]).toContain('student_name');
  });

  test('class-scoped question reads still answer for a student', async () => {
    if (!ready) return;
    const res = await apiCall('/api/catalog/questions?limit=5', { token: studentCookie });
    expect(res.status).toBe(200);
  });

  test('a chapter title with SQL text is stored as text and read back', async () => {
    if (!ready) return;
    const payload = `${ORIGINAL_CHAPTER_TITLE} ' or 1=1 --`;
    const patched = await apiCall(`/api/catalog/chapters/${chapterId}`, {
      token: adminCookie,
      method: 'PATCH',
      body: { title: payload },
    });
    expect(patched.status).toBe(200);

    const listing = await apiCall('/api/catalog/chapters/all', { token: adminCookie });
    expect(listing.status).toBe(200);
    const row = unwrap<Array<{ id: string; title: string }>>(listing).find(
      (item) => item.id === chapterId,
    );
    expect(row?.title).toBe(payload);
  });

  test('an enrollment code label with SQL text is stored as text', async () => {
    if (!ready) return;
    const code = `regress-${crypto.randomUUID().slice(0, 8)}`;
    const created = await apiCall('/api/admin/enrollment-codes', {
      token: adminCookie,
      method: 'POST',
      body: { classId, code, label: 'Regression' },
    });
    expect(created.status).toBe(201);
    enrollmentCodeId = unwrap<{ id: string }>(created).id;

    const patched = await apiCall(`/api/admin/enrollment-codes/${enrollmentCodeId}`, {
      token: adminCookie,
      method: 'PATCH',
      body: { label: INJECTED_LABEL },
    });
    expect(patched.status).toBe(200);

    const listing = await apiCall('/api/admin/enrollment-codes', { token: adminCookie });
    expect(listing.status).toBe(200);
    const row = unwrap<Array<{ id: string; label: string }>>(listing).find(
      (item) => item.id === enrollmentCodeId,
    );
    expect(row?.label).toBe(INJECTED_LABEL);
  });

  test('a profile name with a quote is stored as text and read back', async () => {
    if (!ready) return;
    const name = "Risk O'Brien";
    const patched = await apiCall(`/api/auth/users/${studentId}`, {
      token: adminCookie,
      method: 'PATCH',
      body: { fullName: name },
    });
    expect(patched.status).toBe(200);

    const users = await apiCall('/api/auth/users', { token: adminCookie });
    expect(users.status).toBe(200);
    const row = unwrap<Array<{ id: string; fullName: string }>>(users).find(
      (item) => item.id === studentId,
    );
    expect(row?.fullName).toBe(name);

    // Restore so the student fixture stays predictable for other suites.
    await apiCall(`/api/auth/users/${studentId}`, {
      token: adminCookie,
      method: 'PATCH',
      body: { fullName: ORIGINAL_STUDENT_NAME },
    });
  });

  test('the database is still intact after the payloads', async () => {
    if (!ready) return;
    const rows = await dbQuery<{ count: string }>(
      'select count(*)::text as count from public.profiles',
    );
    expect(Number(rows[0]?.count ?? 0)).toBeGreaterThan(0);
    const chapters = await dbQuery<{ count: string }>(
      "select count(*)::text as count from public.chapters where title like 'Mechanics%'",
    );
    expect(Number(chapters[0]?.count ?? 0)).toBeGreaterThan(0);
  });
});
