import { describe, expect, test } from 'bun:test';
import { ensureAdminSession, seedCatalog } from './helpers/seed';
import { apiCall, apiHealthy, integrationConfigured, unwrap } from './helpers/integration';

/** Pagination + bounded-read regressions for the high-volume catalog lists. */

let token = '';
let subjectId = '';

async function setup(): Promise<boolean> {
  if (!integrationConfigured || !(await apiHealthy())) return false;
  await seedCatalog();
  if (!token) token = await ensureAdminSession();
  if (!subjectId) {
    // Any subject that actually has questions is enough; a bounded probe keeps
    // setup fast even when the catalog grows large.
    const questions = unwrap<any[]>(await apiCall('/api/catalog/questions?limit=3', { token }));
    subjectId = questions[0]?.subjectId ?? '';
  }
  return Boolean(subjectId);
}

describe.skipIf(!integrationConfigured)('pagination and bounded reads', () => {
  test(
    'question list honours limit and offset without duplicates',
    async () => {
      if (!(await setup())) return;
      const first = unwrap<any[]>(
        await apiCall(`/api/catalog/questions?subjectId=${subjectId}&limit=2&offset=0`, { token }),
      );
      const second = unwrap<any[]>(
        await apiCall(`/api/catalog/questions?subjectId=${subjectId}&limit=2&offset=2`, { token }),
      );
      expect(first.length).toBeLessThanOrEqual(2);
      expect(second.length).toBeLessThanOrEqual(2);
      const firstIds = new Set(first.map((item) => item.id));
      for (const item of second) expect(firstIds.has(item.id)).toBe(false);
    },
    30_000,
  );

  test(
    'oversized limit and negative offset are rejected',
    async () => {
      if (!(await setup())) return;
      const huge = await apiCall('/api/catalog/questions?limit=999999', { token });
      expect(huge.status).toBe(400);
      const negative = await apiCall('/api/catalog/questions?offset=-1', { token });
      expect(negative.status).toBe(400);
    },
    30_000,
  );

  test(
    'topic and chapter lists are bounded by limit',
    async () => {
      if (!(await setup())) return;
      const topics = unwrap<any[]>(
        await apiCall(`/api/catalog/topics?subjectId=${subjectId}&limit=1`, { token }),
      );
      expect(topics.length).toBeLessThanOrEqual(1);
      const chapters = unwrap<any[]>(
        await apiCall(`/api/catalog/chapters?subjectId=${subjectId}&limit=1`, { token }),
      );
      expect(chapters.length).toBeLessThanOrEqual(1);
    },
    30_000,
  );
});
