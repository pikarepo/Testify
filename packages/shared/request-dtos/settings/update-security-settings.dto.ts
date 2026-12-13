import { z } from 'zod';
import { hasAtLeastOneField, uniqueStrings } from '../../lib/validations';
import { emailDomainDto } from './email-domain.dto';
import { examPolicyFields } from './exam-policy.dto';

import { rateLimitFields } from './rate-limit.dto';

export const optionalAllowedEmailDomainsSchema = z
  .array(emailDomainDto)
  .max(100)
  .refine(uniqueStrings, 'allowedEmailDomains must be unique')
  .optional();
export type optionalAllowedEmailDomainsType = z.infer<typeof optionalAllowedEmailDomainsSchema>;

export const optionalExamSecondsSchema = examPolicyFields.examSecondsPerQuestion.optional();
export type optionalExamSecondsType = z.infer<typeof optionalExamSecondsSchema>;

export const optionalExamMaxAttemptsSchema = examPolicyFields.examMaxAttempts.optional();
export type optionalExamMaxAttemptsType = z.infer<typeof optionalExamMaxAttemptsSchema>;

export const optionalExamPassPctSchema = examPolicyFields.examPassPercentage.optional();
export type optionalExamPassPctType = z.infer<typeof optionalExamPassPctSchema>;

export const optionalExamLateGraceSchema = examPolicyFields.examLateGraceSeconds.optional();
export type optionalExamLateGraceType = z.infer<typeof optionalExamLateGraceSchema>;

export const optionalRateLimitUpdateSchema = z
  .object(rateLimitFields)
  .partial()
  .refine(hasAtLeastOneField, 'Provide at least one field to update')
  .optional();
export type optionalRateLimitUpdateType = z.infer<typeof optionalRateLimitUpdateSchema>;

export const updateSecuritySettingsDto = z
  .object({
    allowedEmailDomains: optionalAllowedEmailDomainsSchema,
    examSecondsPerQuestion: optionalExamSecondsSchema,
    examMaxAttempts: optionalExamMaxAttemptsSchema,
    examPassPercentage: optionalExamPassPctSchema,
    examLateGraceSeconds: optionalExamLateGraceSchema,
    rateLimit: optionalRateLimitUpdateSchema,
  })
  .refine(hasAtLeastOneField, 'Provide at least one field to update');

export type updateSecuritySettingsType = z.infer<typeof updateSecuritySettingsDto>;
