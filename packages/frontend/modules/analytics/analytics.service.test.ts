import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { http } from '../../lib';
import { analyticsService, subjectIdsCsv } from './analytics.service';

const original = {
  get: http.get,
  post: http.post,
  delete: http.delete,
  download: http.download,
};

interface CapturedCall {
  method: string;
  url: string;
  body?: unknown;
  options?: unknown;
}

let calls: CapturedCall[] = [];

beforeEach(() => {
  calls = [];
  http.get = (async (url: string, options?: unknown) => {
    calls.push({ method: 'GET', url, options });
    return {};
  }) as typeof http.get;
  http.post = (async (url: string, body?: unknown, options?: unknown) => {
    calls.push({ method: 'POST', url, body, options });
    return {};
  }) as typeof http.post;
  http.delete = (async (url: string, body?: unknown, options?: unknown) => {
    calls.push({ method: 'DELETE', url, body, options });
    return null;
  }) as typeof http.delete;
  http.download = (async (url: string, options?: unknown) => {
    calls.push({ method: 'DOWNLOAD', url, options });
    return new Blob(['a,b']);
  }) as typeof http.download;
});

afterEach(() => {
  Object.assign(http, original);
});

describe('analytics service', () => {
  test('normalizes subject filters for the wire', () => {
    expect(subjectIdsCsv(undefined)).toBe('');
    expect(subjectIdsCsv([])).toBe('');
    expect(subjectIdsCsv('s1,s2')).toBe('s1,s2');
    expect(subjectIdsCsv(['s1', 's2'])).toBe('s1,s2');
  });

  test('forwards midterm and subject filters on both progress endpoints', async () => {
    await analyticsService.getMyProgress({ midtermId: 'm1', subjectIds: ['s1', 's2'] });
    await analyticsService.getStudentProgress('student-1', { subjectIds: 's3' });
    await analyticsService.getStudentProgress('student-1');
    await analyticsService.getMyProgress();

    expect(calls.map((call) => call.url)).toEqual([
      '/analytics/me/progress?midtermId=m1&subjectIds=s1%2Cs2',
      '/analytics/students/student-1/progress?subjectIds=s3',
      '/analytics/students/student-1/progress',
      '/analytics/me/progress',
    ]);
  });

  test('encodes path ids and the report midterm filter', async () => {
    await analyticsService.getStudentReport('user/with space');
    await analyticsService.getMyReport('mid term&x');
    await analyticsService.getAttemptDetail('attempt/1');
    await analyticsService.listStudentAttempts('student/1');

    expect(calls.map((call) => call.url)).toEqual([
      '/analytics/students/user%2Fwith%20space/report',
      '/analytics/me/report?midtermId=mid%20term%26x',
      '/analytics/attempts/attempt%2F1',
      '/analytics/students/student%2F1/attempts',
    ]);
  });

  test('sends page and limit and trims a non-empty search', async () => {
    await analyticsService.listStudents({ page: 2, limit: 25, search: '  ada  ' });
    await analyticsService.listStudents({ page: 1, limit: 10, search: '   ' });

    expect(calls[0]?.url).toBe('/analytics/students?page=2&limit=25&search=ada');
    expect(calls[1]?.url).toBe('/analytics/students?page=1&limit=10');
  });

  test('serializes attempt-ledger filters', async () => {
    await analyticsService.listAllAttempts({
      page: 3,
      limit: 50,
      studentId: 'student-1',
      status: 'submitted',
      includeVoided: true,
    });

    const params = new URLSearchParams(calls[0]?.url.split('?')[1]);
    expect(calls[0]?.url.startsWith('/analytics/attempts?')).toBe(true);
    expect(params.get('page')).toBe('3');
    expect(params.get('limit')).toBe('50');
    expect(params.get('studentId')).toBe('student-1');
    expect(params.get('status')).toBe('submitted');
    expect(params.get('includeVoided')).toBe('true');
  });

  test('requests the CSV export as a download with filters and an Accept header', async () => {
    await analyticsService.exportAttemptsCsv({
      studentId: 'student-1',
      status: 'in_progress',
      includeVoided: true,
    });
    await analyticsService.exportAttemptsCsv();

    expect(calls[0]?.url).toBe(
      '/analytics/export.csv?studentId=student-1&status=in_progress&includeVoided=true',
    );
    expect(calls[0]?.options).toEqual({ headers: { Accept: 'text/csv' } });
    expect(calls[1]?.url).toBe('/analytics/export.csv');
  });

  test('posts extend, void and review payloads to the right attempt', async () => {
    await analyticsService.extendAttempt('attempt-1', { minutes: 5 });
    await analyticsService.voidAttempt('attempt-2', { reason: 'left the room' });
    await analyticsService.reviewAttemptResponse('attempt-3', {
      awardedMarks: 70,
      feedback: 'Good',
      questionId: 'q1',
    });

    expect(calls.map((call) => call.method)).toEqual(['POST', 'POST', 'POST']);
    expect(calls.map((call) => call.url)).toEqual([
      '/analytics/attempts/attempt-1/extend',
      '/analytics/attempts/attempt-2/void',
      '/analytics/attempts/attempt-3/review',
    ]);
    expect(calls[2]?.body).toEqual({
      awardedMarks: 70,
      feedback: 'Good',
      questionId: 'q1',
    });
  });

  test('deletes an attempt by encoded id', async () => {
    await analyticsService.deleteAttempt('attempt/1');

    expect(calls[0]).toMatchObject({
      method: 'DELETE',
      url: '/analytics/attempts/attempt%2F1',
    });
  });

  test('passes the abort signal through to every read', async () => {
    const controller = new AbortController();
    await analyticsService.getOverview({ signal: controller.signal });

    expect(calls[0]?.options).toEqual({ signal: controller.signal });
  });
});
