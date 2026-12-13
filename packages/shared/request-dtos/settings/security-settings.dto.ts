import { z } from 'zod';

import {
  defaultExamLateGraceSchema,
  defaultExamMaxAttemptsSchema,
  defaultExamPassPctSchema,
  defaultExamSecondsSchema,
} from '../../dtos';
import { uniqueStrings } from '../../lib/validations';
import { emailDomainDto } from './email-domain.dto';
import { rateLimitSettingsDto } from './rate-limit.dto';

export const defaultAllowedEmailDomainsSchema = z
  .array(emailDomainDto)
  .max(100)
  .refine(uniqueStrings, 'allowedEmailDomains must be unique')
  .default([]);
export type defaultAllowedEmailDomainsType = z.infer<typeof defaultAllowedEmailDomainsSchema>;

export const securitySettingsDto = z.object({
  allowedEmailDomains: defaultAllowedEmailDomainsSchema,
  examSecondsPerQuestion: defaultExamSecondsSchema,
  examMaxAttempts: defaultExamMaxAttemptsSchema,
  examPassPercentage: defaultExamPassPctSchema,
  examLateGraceSeconds: defaultExamLateGraceSchema,
  rateLimit: rateLimitSettingsDto,
});

export type SecuritySettings = z.infer<typeof securitySettingsDto>;
export type securitySettingsType = z.infer<typeof securitySettingsDto>;
