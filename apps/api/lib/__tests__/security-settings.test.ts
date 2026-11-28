import { describe, expect, test } from 'bun:test';
import { SecuritySettingsSchema } from 'app-shared';
import { isEmailDomainAllowed, normalizeSecuritySettings } from '../security-settings';

const base = {
  allowedEmailDomains: [] as string[],
  rateLimit: {
    enabled: true,
    windowMs: 60_000,
    max: 120,
    authMax: 30,
    submitMax: 10,
  },
};

describe('security settings', () => {
  test('empty allowlist permits every domain', () => {
    expect(isEmailDomainAllowed('student@gmail.com', [])).toBe(true);
    expect(isEmailDomainAllowed('student@superior.edu.pk', [])).toBe(true);
  });

  test('allowlist is exact and case-insensitive', () => {
    const domains = ['superior.edu.pk'];
    expect(isEmailDomainAllowed('Student@Superior.edu.pk', domains)).toBe(true);
    expect(isEmailDomainAllowed('student@gmail.com', domains)).toBe(false);
    expect(isEmailDomainAllowed('student@mail.superior.edu.pk', domains)).toBe(false);
  });

  test('schema strips @ and normalizes domains', () => {
    const parsed = SecuritySettingsSchema.parse({
      ...base,
      allowedEmailDomains: ['@Superior.edu.pk', ' GMAIL.com '],
    });
    const settings = normalizeSecuritySettings(parsed);

    expect(settings.allowedEmailDomains).toEqual(['superior.edu.pk', 'gmail.com']);
  });
});
