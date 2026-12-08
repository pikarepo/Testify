import { envConfig } from '../config/environments.ts';
import { get, post, put } from '../lib/api.ts';
import { sessionFor } from '../lib/auth.ts';
import { allPassed, expectArray, expectObject } from '../lib/checks.ts';
import { startOrResumeAttempt } from '../lib/flows.ts';
import { pace, runJourney, think } from '../lib/journey.ts';
import { answersFromAttempt } from '../lib/payloads.ts';

interface AttemptSummary {
  id: string;
  status?: string;
}

interface AttemptDetail {
  attempt?: AttemptSummary;
}

interface AttemptGrade {
  attemptId?: string;
  total?: number;
  percentage?: number;
}

/**
 * The real graded-test lifecycle: resume or start, autosave, submit, then read
 * the result. This is the flow that touches Postgres writes, grading and the
 * strictest rate limit (submit: 10/min per user).
 */
export function studentJourney(): boolean {
  return runJourney('student', () => {
    if (!envConfig.allowWrites) {
      throw new Error(
        'Student journey writes attempts. Set ALLOW_PRODUCTION_WRITES=true only against a disposable target.',
      );
    }

    const session = sessionFor('student');
    const tags = { journey: 'student' };

    const attempt = startOrResumeAttempt(session, tags);

    if (!attempt) {
      // EXAM_MAX_ATTEMPTS exhausted (default 3). Keep the account's read path
      // exercised instead of reporting a legitimate 409 as an outage.
      const history = get<AttemptSummary[]>('/api/attempts/my', { session, tags });
      const report = get('/api/analytics/me/report', { session, tags });
      const progress = get('/api/analytics/me/progress', { session, tags });
      pace();
      return allPassed(history, report, progress);
    }

    const saved = put(
      `/api/attempts/${attempt.id}/progress`,
      { answers: answersFromAttempt(attempt, 0.5) },
      { session, tags, expectedStatus: [200, 409] },
    );

    think();
    pace();

    const submitted = post<AttemptGrade>(
      `/api/attempts/${attempt.id}/submit`,
      { answers: answersFromAttempt(attempt, 0.8) },
      { session, tags, expectedStatus: [200, 409] },
    );

    const history = get<AttemptSummary[]>('/api/attempts/my', { session, tags });
    const report = get('/api/analytics/me/report', { session, tags });
    const progress = get('/api/analytics/me/progress', { session, tags });
    const detail = get<AttemptDetail>(`/api/attempts/${attempt.id}`, {
      session,
      tags,
      expectedStatus: [200, 404],
    });

    const shapes =
      expectArray(history.data, 'attempt history is an array') &&
      (submitted.status !== 200 || expectObject(submitted.data, 'submit returns a grade'));

    pace();

    return allPassed(saved, submitted, history, report, progress, detail, shapes);
  });
}
