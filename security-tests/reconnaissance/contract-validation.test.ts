import { describe, expect } from 'bun:test';
import {
  blockUserDto,
  enrollmentCodeCreateDto,
  quizAssignmentCreateDto,
  refreshSessionDto,
  setRoleDto,
  startAttemptDto,
  updateSecuritySettingsDto,
  verifyEnrollmentCodeDto,
} from 'app-shared';
import { hasFixtures, requireFixtures } from '../config/test-identities';
import { api } from '../helpers/api-client';
import { expectError, expectNoInternalDisclosure, expectSuccess } from '../helpers/assertions';
import { securityTest as test } from '../helpers/security-test';
import { buildAssignmentPayload } from '../helpers/test-data';

describe.skipIf(!process.env.TEST_BASE_URL || !process.env.TEST_BASE_URL)(
  'shared request contract validation',
  () => {
    test('enrollment verification DTO enforces a bounded code string', () => {
      expect(verifyEnrollmentCodeDto.safeParse({ code: 'GQ-5C27-8W43' }).success).toBe(true);
      expect(verifyEnrollmentCodeDto.safeParse({ code: 123 }).success).toBe(false);
      expect(verifyEnrollmentCodeDto.safeParse({ code: '' }).success).toBe(false);
      expect(verifyEnrollmentCodeDto.safeParse({ code: 'A'.repeat(200) }).success).toBe(false);
    });

    test('attempt start DTO enforces question count and field types', () => {
      const valid = {
        questionCount: 10,
        questionKinds: ['mcq'],
        types: ['conceptual'],
        difficultyMode: 'mixed',
      };

      expect(startAttemptDto.safeParse(valid).success).toBe(true);
      expect(startAttemptDto.safeParse({ ...valid, questionCount: 0 }).success).toBe(false);
      expect(startAttemptDto.safeParse({ ...valid, questionCount: 201 }).success).toBe(false);
      expect(startAttemptDto.safeParse({ ...valid, questionKinds: 'mcq' }).success).toBe(false);
    });

    test('security settings DTO rejects empty updates and out-of-range values', () => {
      expect(updateSecuritySettingsDto.safeParse({}).success).toBe(false);
      expect(updateSecuritySettingsDto.safeParse({ examPassPercentage: 101 }).success).toBe(false);
      expect(updateSecuritySettingsDto.safeParse({ examPassPercentage: 50 }).success).toBe(true);
    });

    test('role, block, refresh, and enrollment code DTOs reject malformed input', () => {
      expect(setRoleDto.safeParse({ role: 'admin' }).success).toBe(true);
      expect(setRoleDto.safeParse({ role: 'superadmin' }).success).toBe(false);
      expect(blockUserDto.safeParse({ blocked: true }).success).toBe(true);
      expect(blockUserDto.safeParse({ blocked: 'yes' }).success).toBe(false);
      expect(refreshSessionDto.safeParse({}).success).toBe(false);

      expect(
        enrollmentCodeCreateDto.safeParse({
          classId: '00000000-0000-4000-8000-000000000000',
          code: 'SEC-ABC-123',
        }).success,
      ).toBe(true);
      expect(enrollmentCodeCreateDto.safeParse({ classId: 'not-a-uuid' }).success).toBe(false);
      expect(
        enrollmentCodeCreateDto.safeParse({
          classId: '00000000-0000-4000-8000-000000000000',
          code: 'bad code!',
        }).success,
      ).toBe(false);
    });

    test('assignment creation DTO accepts a valid synthetic payload', () => {
      if (!hasFixtures()) {
        return;
      }

      const fixtures = requireFixtures();
      expect(quizAssignmentCreateDto.safeParse(buildAssignmentPayload(fixtures)).success).toBe(
        true,
      );
      expect(
        quizAssignmentCreateDto.safeParse({ ...buildAssignmentPayload(fixtures), title: '' })
          .success,
      ).toBe(false);
      expect(
        quizAssignmentCreateDto.safeParse({ ...buildAssignmentPayload(fixtures), questionCount: 0 })
          .success,
      ).toBe(false);
    });
  },
);

describe.skipIf(!process.env.TEST_BASE_URL)('server-side contract enforcement', () => {
  test('malformed JSON is rejected with a validation envelope', async () => {
    const response = await api.request('POST', '/enrollment/verify', {
      rawBody: '{"code":',
      contentType: 'application/json',
    });

    expectError(response, [400]);
    expectNoInternalDisclosure(response.text);
  });

  test('empty JSON object is rejected with validation details', async () => {
    const response = await api.post('/enrollment/verify', {});
    expectError(response, [400], 'VALIDATION_ERROR');
    expectNoInternalDisclosure(response.text);
  });

  test('valid enrollment code returns class metadata without echoing the code', async () => {
    if (!hasFixtures()) {
      return;
    }

    const fixtures = requireFixtures();
    const response = await api.post('/enrollment/verify', { code: fixtures.enrollmentCode });
    const envelope = expectSuccess(response);

    expect(envelope).not.toHaveProperty('code');
    expect(JSON.stringify(envelope)).not.toContain(fixtures.enrollmentCode);
  });

  test('invalid UUID path and query parameters fail validation', async () => {
    const query = await api.get('/catalog/classes?semesterId=not-a-uuid');
    expectError(query, [400], 'VALIDATION_ERROR');

    const path = await api.get('/analytics/students/not-a-uuid/report');
    expect([400, 401]).toContain(path.status);
    expectNoInternalDisclosure(path.text);
  });

  test('oversized and negative pagination values fail validation', async () => {
    const tooLarge = await api.get('/catalog/questions?limit=999999&offset=-1');
    expect([400, 401, 403]).toContain(tooLarge.status);
    expectNoInternalDisclosure(tooLarge.text);
  });
});
