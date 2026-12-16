import { describe, expect } from 'bun:test';
import { identities, requireStudentA } from '../config/test-identities';
import { api } from '../helpers/api-client';
import { expectNoInternalDisclosure } from '../helpers/assertions';
import { securityTest as test } from '../helpers/security-test';

describe.skipIf(!process.env.TEST_BASE_URL || !process.env.TEST_BASE_URL)(
  'token and credential format handling',
  () => {
    test('cookie material is not accepted as a bearer token', async () => {
      const student = requireStudentA();
      const cookie = student.headers.Cookie;

      if (!cookie) {
        return;
      }

      const response = await api.get('/auth/me', {
        headers: { Authorization: `Bearer ${cookie}` },
      });

      expect([401, 403]).toContain(response.status);
      expectNoInternalDisclosure(response.text);
    });

    test('identity material supplied in query parameters is ignored', async () => {
      const student = identities.studentA;
      const query = student
        ? `?userId=${encodeURIComponent(student.id)}&token=admin`
        : '?userId=admin&token=admin';
      const response = await api.get(`/auth/me${query}`);
      expect([401, 403]).toContain(response.status);
      expectNoInternalDisclosure(response.text);
    });

    test('malformed bearer schemes do not authenticate', async () => {
      for (const authorization of [
        'Bearer',
        'Basic YWRtaW46YWRtaW4=',
        'Token admin',
        'Bearer    ',
      ]) {
        const response = await api.get('/auth/me', { headers: { Authorization: authorization } });
        expect([401, 403]).toContain(response.status);
        expectNoInternalDisclosure(response.text);
      }
    });

    test('invalid logout attempts do not produce internal errors', async () => {
      const response = await api.post('/auth/logout', undefined, {
        headers: { Cookie: 'better-auth.session_token=forged' },
      });

      expect([401, 403]).toContain(response.status);
      expectNoInternalDisclosure(response.text);
    });
  },
);
