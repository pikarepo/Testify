import { describe, expect } from 'bun:test';
import { originUrl } from '../config/target';
import { api } from '../helpers/api-client';
import {
  expectError,
  expectNoInternalDisclosure,
  expectSecurityHeaders,
  isRecord,
} from '../helpers/assertions';
import { securityTest as test } from '../helpers/security-test';

const protectedGetEndpoints = [
  '/auth/me',
  '/auth/users',
  '/auth/users/blocked',
  '/admin/settings',
  '/admin/enrollment-codes',
  '/analytics/overview',
  '/analytics/students',
  '/analytics/attempts',
  '/analytics/export.csv',
  '/analytics/me/progress',
  '/analytics/me/report',
  '/attempts/active',
  '/attempts/my',
  '/catalog/assignments',
  '/catalog/assignments/mine',
  '/catalog/chapters/all',
  '/catalog/subjects',
  '/quiz/admin/stats',
  '/submissions/assignments/00000000-0000-4000-8000-000000000000/mine',
  '/submissions/00000000-0000-4000-8000-000000000000',
];

const protectedMutationEndpoints: Array<{
  method: 'POST' | 'PATCH' | 'DELETE';
  path: string;
  body: unknown;
}> = [
  { method: 'POST', path: '/attempts', body: {} },
  { method: 'POST', path: '/catalog/assignments', body: {} },
  { method: 'POST', path: '/catalog/import', body: {} },
  { method: 'POST', path: '/admin/enrollment-codes', body: {} },
  { method: 'POST', path: '/catalog/classes', body: {} },
  { method: 'PATCH', path: '/admin/settings', body: {} },
  {
    method: 'PATCH',
    path: '/auth/users/00000000-0000-4000-8000-000000000000/role',
    body: { role: 'admin' },
  },
  {
    method: 'DELETE',
    path: '/catalog/assignments/00000000-0000-4000-8000-000000000000',
    body: undefined,
  },
];

describe.skipIf(!process.env.TEST_BASE_URL || !process.env.TEST_BASE_URL)(
  'black-box endpoint discovery',
  () => {
    test('protected GET endpoints reject unauthenticated requests', async () => {
      for (const path of protectedGetEndpoints) {
        const response = await api.get(path);
        expect([401, 403]).toContain(response.status);
        expectNoInternalDisclosure(response.text);
        expectSecurityHeaders(response);
      }
    });

    test('protected mutation endpoints reject unauthenticated requests', async () => {
      for (const endpoint of protectedMutationEndpoints) {
        const response = await api.request(endpoint.method, endpoint.path, { body: endpoint.body });
        expect([401, 403]).toContain(response.status);
        expectNoInternalDisclosure(response.text);
      }
    });

    test('method override and alternate identity headers do not bypass authentication', async () => {
      const override = await api.get('/auth/me', {
        headers: { 'X-HTTP-Method-Override': 'POST', 'X-User-Id': 'admin', 'X-User-Role': 'admin' },
      });

      expect([401, 403]).toContain(override.status);

      const postMe = await api.post('/auth/me', {});
      expect([401, 403, 404, 405]).toContain(postMe.status);
      expect(postMe.status).not.toBe(200);
    });

    test('unknown routes return a safe not-found envelope', async () => {
      const response = await api.get('/definitely-not-a-route');
      expectError(response, [404]);
      expectNoInternalDisclosure(response.text);
    });

    test('health endpoint is reachable and does not leak internal errors', async () => {
      const response = await api.get(originUrl('/health'));
      expect(response.status).toBe(200);
      expect(isRecord(response.data)).toBe(true);

      if (isRecord(response.data)) {
        expect(response.data.success).toBe(true);
        expect(isRecord(response.data.data)).toBe(true);
        if (isRecord(response.data.data)) {
          expect(response.data.data.status).toBe('ok');
        }
      }

      expectNoInternalDisclosure(response.text);
      expectSecurityHeaders(response);
    });

    test('public version endpoints return a clean empty-release or metadata response', async () => {
      for (const path of ['/app/version/latest', '/app/version/download']) {
        const response = await api.get(path);
        expect([200, 404]).toContain(response.status);
        expectNoInternalDisclosure(response.text);

        if (response.status === 404) {
          const error = expectError(response, [404]);
          expect(error.code).toBe('NO_RELEASE');
        }
      }
    });

    test('public enrollment verification rejects an invalid code cleanly', async () => {
      const response = await api.post('/enrollment/verify', { code: 'INVALID-CODE-000' });
      expectError(response, [403]);
      expectNoInternalDisclosure(response.text);
    });

    test('public responses include baseline security headers', async () => {
      const response = await api.get('/auth/me');
      expect([401, 403]).toContain(response.status);
      expectSecurityHeaders(response);
    });

    test('cross-origin preflight does not allow arbitrary origins', async () => {
      const response = await api.request('OPTIONS', '/auth/users', {
        headers: {
          Origin: 'https://evil.example',
          'Access-Control-Request-Method': 'GET',
        },
      });

      expect(response.status).toBe(204);
      expect(response.headers.get('access-control-allow-origin')).toBeNull();
    });
  },
);
