import { get, post } from './api.ts';
import type { Session } from './dataset.ts';
import type { StartedAttempt } from './payloads.ts';
import { startAttemptBody } from './payloads.ts';

/**
 * Reusable multi-request flows. Journeys stay readable, and the tricky parts
 * (single active attempt, exhausted attempt quota) live in one place.
 */

/**
 * The API allows exactly one in-progress attempt and caps graded attempts per
 * student (EXAM_MAX_ATTEMPTS, default 3). If the account has no attempts left,
 * return null and let the caller fall back to read-only traffic instead of
 * marking a legitimate 409 as a failure.
 */
export function startOrResumeAttempt(
  session: Session,
  tags: Record<string, string>,
): StartedAttempt | null {
  const active = get<StartedAttempt>('/api/attempts/active', { session, tags });

  if (active.data?.id) return active.data;

  const started = post<StartedAttempt>('/api/attempts', startAttemptBody(), {
    session,
    expectedStatus: [201, 409],
    tags,
  });

  if (started.status === 201 && started.data) return started.data;

  // 409: another iteration/submit won the race, or the quota is exhausted.
  const retry = get<StartedAttempt>('/api/attempts/active', { session, tags });
  return retry.data?.id ? retry.data : null;
}
