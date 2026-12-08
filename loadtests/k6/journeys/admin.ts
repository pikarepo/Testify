import { envConfig } from '../config/environments.ts';
import { get, rawGet } from '../lib/api.ts';
import { sessionFor } from '../lib/auth.ts';
import { allPassed, expectArray, expectObject } from '../lib/checks.ts';
import { fixtures } from '../lib/dataset.ts';
import { runJourney, think } from '../lib/journey.ts';

interface Identified {
  id: string;
}

interface Overview {
  [key: string]: unknown;
}

interface AttemptRow {
  id: string;
}

/**
 * The admin dashboard is the heaviest read surface: user enumeration, aggregate
 * analytics, attempt lists, CSV export and full catalog listings. It is a low
 * percentage of traffic but a disproportionate share of database work.
 */
export function adminJourney(): boolean {
  return runJourney('admin', () => {
    if (!envConfig.allowWrites) {
      throw new Error(
        'Admin journey exposes user data and exports. Refusing against production unless ALLOW_PRODUCTION_WRITES=true.',
      );
    }

    const session = sessionFor('admin');
    const tags = { journey: 'admin' };

    const me = get('/api/auth/me', { session, tags });
    const users = get<Identified[]>('/api/auth/users', { session, tags });
    const blocked = get<Identified[]>('/api/auth/users/blocked', { session, tags });
    const overview = get<Overview>('/api/analytics/overview', { session, tags });
    const students = get('/api/analytics/students?page=1&limit=20', { session, tags });
    const attempts = get<AttemptRow[]>('/api/analytics/attempts?page=1&limit=20', {
      session,
      tags,
    });
    const settings = get('/api/admin/settings', { session, tags });
    const stats = get('/api/quiz/admin/stats', { session, tags });
    const assignments = get<Identified[]>('/api/catalog/assignments', { session, tags });
    const chapters = get('/api/catalog/chapters/all?limit=50', { session, tags });
    const codes = get<Identified[]>('/api/admin/enrollment-codes', { session, tags });

    // Drill-down reads the dashboard performs when a teacher opens a student or
    // an attempt. Fixture-driven so a placeholder dataset still runs.
    const studentId = fixtures().studentId;
    const studentReport = studentId
      ? get(`/api/analytics/students/${studentId}/report`, { session, tags })
      : null;
    const studentProgress = studentId
      ? get(`/api/analytics/students/${studentId}/progress`, { session, tags })
      : null;
    const studentAttempts = studentId
      ? get(`/api/analytics/students/${studentId}/attempts`, { session, tags })
      : null;

    const attemptId = attempts.data?.[0]?.id;
    const attemptDetail = attemptId
      ? get(`/api/analytics/attempts/${attemptId}`, { session, tags })
      : null;

    // CSV export bypasses the JSON envelope, so it uses the raw helper.
    const csv = rawGet('/api/analytics/export.csv', {
      session,
      expectedStatus: [200],
      tags,
      endpoint: '/api/analytics/export.csv',
    });

    const shapes =
      expectArray(users.data, 'users is an array') &&
      expectArray(blocked.data, 'blocked users is an array') &&
      expectObject(overview.data, 'overview is an object') &&
      expectArray(assignments.data, 'assignments is an array') &&
      expectArray(codes.data, 'enrollment codes is an array');

    think();

    return allPassed(
      me,
      users,
      blocked,
      overview,
      students,
      attempts,
      settings,
      stats,
      assignments,
      chapters,
      codes,
      studentReport,
      studentProgress,
      studentAttempts,
      attemptDetail,
      csv,
      shapes,
    );
  });
}
