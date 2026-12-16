import { describe, expect } from 'bun:test';
import type { TestIdentity } from '../config/test-identities';
import { identities } from '../config/test-identities';
import { api } from '../helpers/api-client';
import { expectNoInternalDisclosure, isRecord } from '../helpers/assertions';
import { securityTest as test } from '../helpers/security-test';

async function findValidDisposableSession(): Promise<TestIdentity | null> {
  const candidates = identities.studentSessions.slice(10).reverse();

  for (const candidate of candidates) {
    if (!candidate.cookie) {
      continue;
    }

    const response = await api.get('/auth/me', { identity: candidate });

    if (response.status === 200) {
      return candidate;
    }
  }

  return null;
}

function hasActiveSession(responseData: unknown): boolean {
  if (!isRecord(responseData)) {
    return false;
  }

  if (isRecord(responseData.session)) {
    return true;
  }

  if (isRecord(responseData.data) && isRecord(responseData.data.session)) {
    return true;
  }

  return false;
}

describe.skipIf(!process.env.TEST_BASE_URL || !process.env.TEST_BASE_URL)(
  'session security',
  () => {
    test('POST /auth/logout invalidates the server-side session', async () => {
      const candidate = await findValidDisposableSession();

      if (!candidate) {
        throw new Error('No valid disposable student session found for logout regression test.');
      }

      const logoutResponse = await api.post('/auth/logout', undefined, { identity: candidate });
      expect([200, 204]).toContain(logoutResponse.status);
      expectNoInternalDisclosure(logoutResponse.text);

      const afterMe = await api.get('/auth/me', { identity: candidate });
      const afterSession = await api.get('/auth/get-session', { identity: candidate });
      const sessionStillAuthenticates = hasActiveSession(afterSession.data);

      expect({
        meStatusAfterLogout: afterMe.status,
        sessionStillAuthenticates,
      }).toEqual({
        meStatusAfterLogout: 401,
        sessionStillAuthenticates: false,
      });
    }, 30000);

    test('unauthenticated logout is rejected', async () => {
      const response = await api.post('/auth/logout');
      expect([401, 403]).toContain(response.status);
      expectNoInternalDisclosure(response.text);
    });

    test('tampered session cookie does not authenticate', async () => {
      const student = identities.studentA;

      if (!student) {
        throw new Error('Student A identity is required.');
      }

      const tampered = `${student.headers.Cookie ?? 'better-auth.session_token=invalid'}x`;
      const response = await api.get('/auth/me', { headers: { Cookie: tampered } });
      expect([401, 403]).toContain(response.status);
      expectNoInternalDisclosure(response.text);
    });
  },
);
