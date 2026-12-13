import { describe, expect, test } from 'bun:test';
import { emailDomainDto } from '../../request-dtos/settings/email-domain.dto';
import {
  examPolicyDefaults,
  examPolicySettingsDto,
} from '../../request-dtos/settings/exam-policy.dto';
import {
  rateLimitDefaults,
  rateLimitSettingsDto,
} from '../../request-dtos/settings/rate-limit.dto';
import {
  defaultAllowedEmailDomainsSchema,
  securitySettingsDto,
} from '../../request-dtos/settings/security-settings.dto';
import {
  optionalAllowedEmailDomainsSchema,
  optionalExamLateGraceSchema,
  optionalExamMaxAttemptsSchema,
  optionalExamPassPctSchema,
  optionalExamSecondsSchema,
  optionalRateLimitUpdateSchema,
  updateSecuritySettingsDto,
} from '../../request-dtos/settings/update-security-settings.dto';
import { blockUserDto } from '../../request-dtos/user/block-user.dto';
import { refreshSessionDto } from '../../request-dtos/user/refresh-session.dto';
import { setRoleDto } from '../../request-dtos/user/set-role.dto';
import { updateUserDto } from '../../request-dtos/user/update-user.dto';

describe('emailDomainDto', () => {
  test('normalizes case, spaces, and a leading @', () => {
    expect(emailDomainDto.parse(' @EXAMPLE.COM ')).toBe('example.com');
    expect(emailDomainDto.parse('sub.example.co.uk')).toBe('sub.example.co.uk');
  });

  test('rejects invalid domains', () => {
    expect(emailDomainDto.safeParse('bad_domain').success).toBe(false);
    expect(emailDomainDto.safeParse('a.b').success).toBe(false);
    expect(emailDomainDto.safeParse('').success).toBe(false);
    expect(emailDomainDto.safeParse('exam ple.com').success).toBe(false);
  });
});

describe('exam policy and rate limit settings DTOs', () => {
  test('examPolicySettingsDto defaults match examPolicyDefaults', () => {
    expect(examPolicySettingsDto.parse({})).toEqual(examPolicyDefaults);
  });

  test('examPolicySettingsDto rejects values outside the field bounds', () => {
    expect(examPolicySettingsDto.safeParse({ examSecondsPerQuestion: 4 }).success).toBe(false);
    expect(examPolicySettingsDto.safeParse({ examSecondsPerQuestion: 601 }).success).toBe(false);
    expect(examPolicySettingsDto.safeParse({ examMaxAttempts: 0 }).success).toBe(false);
    expect(examPolicySettingsDto.safeParse({ examPassPercentage: 101 }).success).toBe(false);
    expect(examPolicySettingsDto.safeParse({ examLateGraceSeconds: 301 }).success).toBe(false);
  });

  test('rateLimitSettingsDto defaults match rateLimitDefaults', () => {
    expect(rateLimitSettingsDto.parse({})).toEqual(rateLimitDefaults);
  });

  test('rateLimitSettingsDto rejects a window below one second', () => {
    expect(rateLimitSettingsDto.safeParse({ windowMs: 999 }).success).toBe(false);
    expect(rateLimitSettingsDto.parse({ windowMs: '1000' }).windowMs).toBe(1000);
  });
});

describe('securitySettingsDto', () => {
  test('fills all defaults when only an empty rate limit object is given', () => {
    const parsed = securitySettingsDto.parse({ rateLimit: {} });
    expect(parsed.allowedEmailDomains).toEqual([]);
    expect(parsed.examSecondsPerQuestion).toBe(60);
    expect(parsed.rateLimit).toEqual(rateLimitDefaults);
  });

  test('requires the rate limit object', () => {
    expect(securitySettingsDto.safeParse({}).success).toBe(false);
  });

  test('normalizes each allowed email domain', () => {
    const parsed = securitySettingsDto.parse({
      rateLimit: {},
      allowedEmailDomains: [' @EXAMPLE.COM ', 'Sub.Example.PK'],
    });
    expect(parsed.allowedEmailDomains).toEqual(['example.com', 'sub.example.pk']);
  });

  test('rejects an invalid domain in the allowed list', () => {
    expect(
      securitySettingsDto.safeParse({ rateLimit: {}, allowedEmailDomains: ['bad_domain'] }).success,
    ).toBe(false);
  });
});

describe('updateSecuritySettingsDto', () => {
  test('rejects empty input and accepts one field to update', () => {
    expect(updateSecuritySettingsDto.safeParse({}).success).toBe(false);
    expect(updateSecuritySettingsDto.parse({ examPassPercentage: 50 }).examPassPercentage).toBe(50);
  });

  test('rejects duplicate allowed email domains', () => {
    expect(
      updateSecuritySettingsDto.safeParse({ allowedEmailDomains: ['a.edu.pk', 'a.edu.pk'] })
        .success,
    ).toBe(false);
    expect(
      updateSecuritySettingsDto.safeParse({ allowedEmailDomains: ['a.edu.pk', 'b.edu.pk'] })
        .success,
    ).toBe(true);
  });

  test('rejects an empty nested rate limit update', () => {
    expect(updateSecuritySettingsDto.safeParse({ rateLimit: {} }).success).toBe(false);
  });

  test('coerces nested rate limit numbers and rejects out-of-range values', () => {
    expect(updateSecuritySettingsDto.parse({ rateLimit: { max: '10' } }).rateLimit?.max).toBe(10);
    expect(updateSecuritySettingsDto.safeParse({ rateLimit: { max: 0 } }).success).toBe(false);
  });
});

describe('wrong type input for settings and user DTOs', () => {
  test('settings DTOs reject null top level and wrong type fields', () => {
    expect(securitySettingsDto.safeParse(null).success).toBe(false);
    expect(updateSecuritySettingsDto.safeParse(null).success).toBe(false);
    expect(updateSecuritySettingsDto.safeParse(undefined).success).toBe(false);
    expect(updateSecuritySettingsDto.safeParse('text').success).toBe(false);
    expect(updateSecuritySettingsDto.safeParse({ allowedEmailDomains: null }).success).toBe(false);
    expect(updateSecuritySettingsDto.safeParse({ allowedEmailDomains: 'a.edu.pk' }).success).toBe(
      false,
    );
    expect(updateSecuritySettingsDto.safeParse({ allowedEmailDomains: [42] }).success).toBe(false);
    expect(updateSecuritySettingsDto.parse({ examPassPercentage: null }).examPassPercentage).toBe(
      0,
    );
    expect(updateSecuritySettingsDto.parse({ examPassPercentage: '50' }).examPassPercentage).toBe(
      50,
    );
    expect(updateSecuritySettingsDto.safeParse({ rateLimit: null }).success).toBe(false);
    expect(updateSecuritySettingsDto.safeParse({ rateLimit: { max: null } }).success).toBe(false);
  });

  test('exam policy DTOs reject wrong type numbers', () => {
    expect(examPolicySettingsDto.safeParse({ examSecondsPerQuestion: null }).success).toBe(false);
    expect(
      examPolicySettingsDto.parse({ examSecondsPerQuestion: '60' }).examSecondsPerQuestion,
    ).toBe(60);
    expect(rateLimitSettingsDto.safeParse({ windowMs: null }).success).toBe(false);
    expect(emailDomainDto.safeParse(null).success).toBe(false);
    expect(emailDomainDto.safeParse(42).success).toBe(false);
    expect(emailDomainDto.safeParse(undefined).success).toBe(false);
  });

  test('user DTOs reject null and wrong type fields', () => {
    expect(updateUserDto.safeParse(null).success).toBe(false);
    expect(updateUserDto.safeParse(undefined).success).toBe(false);
    expect(updateUserDto.safeParse({ fullName: undefined }).success).toBe(false);
    expect(updateUserDto.safeParse({ fullName: 42 }).success).toBe(false);
    expect(updateUserDto.safeParse({ role: null }).success).toBe(false);
    expect(updateUserDto.safeParse({ classId: 42 }).success).toBe(false);
    expect(blockUserDto.safeParse({ blocked: null }).success).toBe(false);
    expect(setRoleDto.safeParse({ role: null }).success).toBe(false);
    expect(setRoleDto.safeParse({ role: 42 }).success).toBe(false);
    expect(refreshSessionDto.safeParse({ refreshToken: null }).success).toBe(false);
    expect(refreshSessionDto.safeParse({ refreshToken: 42 }).success).toBe(false);
  });
});

describe('user DTOs', () => {
  test('updateUserDto rejects empty input', () => {
    expect(updateUserDto.safeParse({}).success).toBe(false);
  });

  test('updateUserDto accepts a null class or semester to clear it', () => {
    expect(updateUserDto.parse({ classId: null }).classId).toBeNull();
    expect(updateUserDto.parse({ semesterId: null }).semesterId).toBeNull();
  });

  test('updateUserDto validates name and role when they are given', () => {
    expect(updateUserDto.parse({ fullName: ' Ada ', role: 'admin' })).toMatchObject({
      fullName: 'Ada',
      role: 'admin',
    });
    expect(updateUserDto.safeParse({ fullName: ' A ' }).success).toBe(false);
    expect(updateUserDto.safeParse({ role: 'teacher' }).success).toBe(false);
  });

  test('blockUserDto requires a boolean and validates the reason', () => {
    expect(blockUserDto.parse({ blocked: true, reason: 'Misuse' }).blocked).toBe(true);
    expect(blockUserDto.safeParse({ blocked: true, reason: 'ab' }).success).toBe(false);
    expect(blockUserDto.safeParse({ blocked: 'true' }).success).toBe(false);
  });

  test('setRoleDto accepts only student and admin', () => {
    expect(setRoleDto.parse({ role: 'student' }).role).toBe('student');
    expect(setRoleDto.safeParse({ role: 'teacher' }).success).toBe(false);
    expect(setRoleDto.safeParse({}).success).toBe(false);
  });

  test('refreshSessionDto requires a non-empty token', () => {
    expect(refreshSessionDto.parse({ refreshToken: 'abc' }).refreshToken).toBe('abc');
    expect(refreshSessionDto.safeParse({ refreshToken: '' }).success).toBe(false);
    expect(refreshSessionDto.safeParse({}).success).toBe(false);
  });
});

describe('blind tests: exam and rate limit field variants', () => {
  test('optional exam schemas accept undefined and coerce strings', () => {
    expect(optionalExamSecondsSchema.parse(undefined)).toBeUndefined();
    expect(optionalExamSecondsSchema.parse('60')).toBe(60);
    expect(optionalExamSecondsSchema.safeParse(4).success).toBe(false);
    expect(optionalExamMaxAttemptsSchema.parse(undefined)).toBeUndefined();
    expect(optionalExamMaxAttemptsSchema.parse(3)).toBe(3);
    expect(optionalExamPassPctSchema.parse(undefined)).toBeUndefined();
    expect(optionalExamPassPctSchema.parse('50')).toBe(50);
    expect(optionalExamLateGraceSchema.parse(undefined)).toBeUndefined();
    expect(optionalExamLateGraceSchema.parse(60)).toBe(60);
  });

  test('optional exam schemas reject null for non-coerced fields and accept null where coerced', () => {
    expect(optionalExamSecondsSchema.safeParse(null).success).toBe(false);
    expect(optionalExamMaxAttemptsSchema.safeParse(null).success).toBe(false);
    expect(optionalExamPassPctSchema.parse(null)).toBe(0);
    expect(optionalExamLateGraceSchema.parse(null)).toBe(0);
  });

  test('optionalRateLimitUpdateSchema accepts undefined and a partial update, rejects empty', () => {
    expect(optionalRateLimitUpdateSchema.parse(undefined)).toBeUndefined();
    expect(optionalRateLimitUpdateSchema.parse({ max: 10 })).toEqual({ max: 10 });
    expect(optionalRateLimitUpdateSchema.safeParse({}).success).toBe(false);
    expect(optionalRateLimitUpdateSchema.safeParse(null).success).toBe(false);
  });
});

describe('blind tests: allowed email domain list variants', () => {
  test('defaultAllowedEmailDomainsSchema defaults missing input to an empty list', () => {
    expect(defaultAllowedEmailDomainsSchema.parse(undefined)).toEqual([]);
    expect(defaultAllowedEmailDomainsSchema.parse([' A.EDU.PK '])).toEqual(['a.edu.pk']);
    expect(defaultAllowedEmailDomainsSchema.safeParse(['a.edu.pk', 'a.edu.pk']).success).toBe(
      false,
    );
    expect(defaultAllowedEmailDomainsSchema.safeParse(null).success).toBe(false);
  });

  test('optionalAllowedEmailDomainsSchema accepts undefined and a unique list', () => {
    expect(optionalAllowedEmailDomainsSchema.parse(undefined)).toBeUndefined();
    expect(optionalAllowedEmailDomainsSchema.parse(['a.edu.pk'])).toEqual(['a.edu.pk']);
    expect(optionalAllowedEmailDomainsSchema.safeParse(['a.edu.pk', 'A.EDU.PK']).success).toBe(
      false,
    );
    expect(optionalAllowedEmailDomainsSchema.safeParse(null).success).toBe(false);
  });
});
