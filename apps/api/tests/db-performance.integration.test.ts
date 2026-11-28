import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import {
  adminEmail,
  apiCall,
  apiHealthy,
  createUser,
  deleteUser,
  integrationConfigured,
  percentile,
  serviceKey,
  signIn,
  supabaseUrl,
  unwrap,
} from './helpers/integration';

/**
 * Performance regression tests against the live database/API. Thresholds are
 * deliberately generous for a remote Supabase project: they catch structural
 * regressions (N+1 queries, unbounded scans, serial bursts) rather than
 * network jitter.
 */

let ready = false;
let token = '';
let subjectId = '';
let expectedQuestionCount = 0;
let userId = '';
const apiP95LimitMs = 12_000;
const dbP95LimitMs = 2_000;

async function timed<T>(load: () => Promise<T>): Promise<{ ms: number; value: T }> {
  const started = performance.now();
  const value = await load();
  return { ms: performance.now() - started, value };
}

async function sample(path: string, repeats = 6): Promise<number[]> {
  const samples: number[] = [];
  // Warm the connection/query caches before measuring.
  await apiCall(path, { token });
  for (let index = 0; index < repeats; index += 1) {
    samples.push((await timed(() => apiCall(path, { token }))).ms);
  }
  return samples;
}

beforeAll(async () => {
  if (!integrationConfigured || !(await apiHealthy())) return;

  const bootstrap = await signIn(adminEmail);
  const classes = unwrap<any[]>(await apiCall('/api/catalog/classes', { token: bootstrap }));
  const classroom =
    classes.find((item) => item.code === 'bscs-1a') ?? classes.find((item) => item.isActive);
  if (!classroom) return;

  const subjects = unwrap<any[]>(await apiCall('/api/catalog/subjects', { token: bootstrap }));
  // Pick the subject with the most questions so the "large list" assertions
  // still mean something after the catalog is reseeded or trimmed.
  for (const subject of subjects) {
    const stats = unwrap<{ total: number }>(
      await apiCall(`/api/quiz/admin/stats?subjectId=${subject.id}`, { token: bootstrap }),
    );
    if ((stats?.total ?? 0) > expectedQuestionCount) {
      expectedQuestionCount = stats.total;
      subjectId = subject.id;
    }
  }
  if (!subjectId) return;

  const user = await createUser({
    email: `perf-${crypto.randomUUID()}@gmail.com`,
    role: 'admin',
    fullName: 'Performance Test Admin',
  });
  userId = user.id;
  token = user.token;
  ready = true;
}, 180_000);

afterAll(async () => {
  if (userId) await deleteUser(userId);
});

describe.skipIf(!integrationConfigured)('database and catalog read performance', () => {
  test('direct question reads by subject stay indexed and bounded', async () => {
    if (!ready) return;
    const samples: number[] = [];
    for (let index = 0; index < 6; index += 1) {
      samples.push(
        (
          await timed(async () => {
            const response = await fetch(
              `${supabaseUrl}/rest/v1/questions?select=id&subject_id=eq.${subjectId}`,
              {
                headers: {
                  apikey: serviceKey,
                  Authorization: `Bearer ${serviceKey}`,
                },
              },
            );
            expect(response.status).toBe(200);
            return response.json();
          })
        ).ms,
      );
    }
    expect(percentile(samples, 0.95)).toBeLessThan(dbP95LimitMs);
  }, 180_000);

  test('catalog list endpoints do not degrade into per-row queries', async () => {
    if (!ready) return;
    const paths = [
      '/api/catalog/subjects',
      `/api/catalog/chapters?subjectId=${subjectId}`,
      `/api/catalog/topics?subjectId=${subjectId}`,
      `/api/catalog/questions?subjectId=${subjectId}`,
      `/api/catalog/subjects/${subjectId}/tree`,
    ];

    for (const path of paths) {
      const samples = await sample(path);
      expect(percentile(samples, 0.95)).toBeLessThan(apiP95LimitMs);
      const first = samples.slice(0, 3).reduce((a, b) => a + b, 0) / 3;
      const last = samples.slice(-3).reduce((a, b) => a + b, 0) / 3;
      // Repeated identical reads must not get progressively slower (leaks/N+1).
      expect(last).toBeLessThan(first * 3 + 3_000);
    }
  }, 180_000);

  test('large question list returns the full set exactly once', async () => {
    if (!ready) return;
    const samples = await sample(`/api/catalog/questions?subjectId=${subjectId}`, 6);
    const result = unwrap<any[]>(
      await apiCall(`/api/catalog/questions?subjectId=${subjectId}`, { token }),
    );
    expect(result.length).toBeGreaterThanOrEqual(Math.min(expectedQuestionCount, 1_000));
    expect(new Set(result.map((question) => question.id)).size).toBe(result.length);
    expect(percentile(samples, 0.95)).toBeLessThan(apiP95LimitMs);
  }, 180_000);

  test('parallel reads remain correct and finish within a bounded wall time', async () => {
    if (!ready) return;
    const path = `/api/catalog/questions?subjectId=${subjectId}`;
    const started = performance.now();
    const responses = await Promise.all(
      Array.from({ length: 6 }, () => apiCall<any>(path, { token })),
    );
    const elapsed = performance.now() - started;

    for (const response of responses) {
      expect(response.status).toBe(200);
      expect(unwrap<any[]>(response).length).toBeGreaterThanOrEqual(
        Math.min(expectedQuestionCount, 1_000),
      );
    }
    expect(elapsed).toBeLessThan(30_000);
  }, 180_000);
});
