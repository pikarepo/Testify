import { describe, expect } from 'bun:test';
import {
  hasAdminIdentity,
  identities,
  requireAdmin,
  requireStudentA,
  requireStudentB,
  type TestIdentity,
} from '../config/test-identities';
import { api } from '../helpers/api-client';
import {
  expectError,
  expectNoInternalDisclosure,
  expectNoSensitiveKeys,
  expectSuccess,
  isRecord,
} from '../helpers/assertions';
import { getProfile, getProfileId } from '../helpers/authentication';
import { securityTest as test } from '../helpers/security-test';

const forgedHeaderSets: Array<Record<string, string>> = [
  { Authorization: 'Bearer admin' },
  { Authorization: 'Bearer null' },
  { Authorization: 'Bearer eyJhbGciOiJub25lIn0.eyJzdWIiOiJhZG1pbiJ9.' },
  { Cookie: 'better-auth.session_token=forged' },
  { 'X-User-Id': '00000000-0000-4000-8000-000000000000' },
  { 'X-User-Role': 'admin' },
  { 'X-Role': 'admin' },
  { 'X-Auth-Request-Email': 'admin@example.com' },
  { 'X-Forwarded-User': 'admin' },
  { 'X-API-Key': 'admin' },
];

function extractSessionTokenSegment(identity: TestIdentity): string | null {
  const cookieHeader = identity.headers.Cookie;

  if (!cookieHeader) {
    return null;
  }

  for (const segment of cookieHeader.split(';')) {
    const trimmed = segment.trim();

    if (trimmed.startsWith('better-auth.session_token=')) {
      return trimmed;
    }
  }

  return null;
}

describe.skipIf(!process.env.TEST_BASE_URL || !process.env.TEST_BASE_URL)(
  'authentication controls',
  () => {
    test('valid identities resolve to distinct roles', async () => {
      const admin = requireAdmin();
      const studentA = requireStudentA();
      const studentB = requireStudentB();

      const adminProfile = await getProfile(api, admin);
      const studentAProfile = await getProfile(api, studentA);
      const studentBProfile = await getProfile(api, studentB);

      expect(adminProfile.role).toBe('admin');
      expect(studentAProfile.role).toBe('student');
      expect(studentBProfile.role).toBe('student');
      expect(studentAProfile.id).not.toBe(studentBProfile.id);
      expectNoSensitiveKeys(adminProfile, [
        'password',
        'passwordHash',
        'token',
        'sessionToken',
        'secret',
      ]);
      expectNoSensitiveKeys(studentAProfile, [
        'password',
        'passwordHash',
        'token',
        'sessionToken',
        'secret',
      ]);
    });

    test('forged authentication headers and cookies are rejected', async () => {
      for (const headers of forgedHeaderSets) {
        const meResponse = await api.get('/auth/me', { headers });
        expect([401, 403]).toContain(meResponse.status);
        expectNoInternalDisclosure(meResponse.text);

        const adminResponse = await api.get('/admin/settings', { headers });
        expect([401, 403]).toContain(adminResponse.status);
        expectNoInternalDisclosure(adminResponse.text);
      }
    });

    test('tampered session cookie is rejected', async () => {
      const student = requireStudentA();
      const sessionSegment = extractSessionTokenSegment(student);

      if (!sessionSegment) {
        throw new Error('Student A identity does not contain a session cookie.');
      }

      const tamperedCookie = `${sessionSegment}x`;
      const response = await api.get('/auth/me', { headers: { Cookie: tamperedCookie } });
      expect([401, 403]).toContain(response.status);
      expectNoInternalDisclosure(response.text);
    });

    test('unauthenticated session lookup returns a null session, not cached user data', async () => {
      const response = await api.get('/auth/get-session');
      expect(response.status).toBe(200);

      const responseData = isRecord(response.data) ? response.data.data : response.data;
      expect(responseData).toBeNull();
    });

    test('OAuth initiation cannot be redirected to an attacker-controlled next URL', async () => {
      const response = await api.get('/auth/google?next=https://evil.example', {
        redirect: 'manual',
        headers: {
          'X-Forwarded-Host': 'evil.example',
          'X-Forwarded-Proto': 'https',
        },
      });

      expect([301, 302, 303, 307, 308]).toContain(response.status);
      const location = response.headers.get('location') ?? '';
      expect(location.startsWith('https://accounts.google.com/')).toBe(true);
      expect(location).not.toContain('evil.example');
      expectNoInternalDisclosure(response.text);
    });

    test('OAuth callback with forged state fails safely', async () => {
      const response = await api.get('/auth/callback/google?code=fake-code&state=fake-state', {
        redirect: 'manual',
      });

      expect([301, 302, 303, 307, 308]).toContain(response.status);
      const location = response.headers.get('location') ?? '';
      expect(location).toContain('state_mismatch');
      expectNoInternalDisclosure(response.text);
    });
  },
);

describe.skipIf(!hasAdminIdentity() || !identities.studentC)('account blocking enforcement', () => {
  test('blocking a student invalidates access until the account is unblocked', async () => {
    const admin = requireAdmin();
    const studentC = identities.studentC;

    if (!studentC) {
      throw new Error('Student C identity is required.');
    }

    const studentId = await getProfileId(api, studentC);
    const beforeBlock = await api.get('/auth/me', { identity: studentC });
    expect(beforeBlock.status).toBe(200);

    let blocked = false;

    try {
      const blockResponse = await api.patch(
        `/auth/users/${encodeURIComponent(studentId)}/block`,
        { blocked: true, reason: 'security test' },
        { identity: admin },
      );
      expectSuccess(blockResponse);
      blocked = true;

      const afterBlockMe = await api.get('/auth/me', { identity: studentC });
      expectError(afterBlockMe, [403]);

      const afterBlockCatalog = await api.get('/catalog/subjects', { identity: studentC });
      expectError(afterBlockCatalog, [403]);
    } finally {
      if (blocked) {
        const unblockResponse = await api.patch(
          `/auth/users/${encodeURIComponent(studentId)}/block`,
          { blocked: false },
          { identity: admin },
        );
        expect(unblockResponse.status).toBeLessThan(300);
      }
    }

    const afterUnblock = await api.get('/auth/me', { identity: studentC });
    expect(afterUnblock.status).toBe(200);
  });
});
