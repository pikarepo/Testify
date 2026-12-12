import { z } from 'zod';

const DOMAIN_PATTERN = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

export const EmailDomainSchema = z
  .string()
  .trim()
  .min(1)
  .max(253)
  .transform((value) => value.toLowerCase().replace(/^@/, ''))
  .refine((value) => DOMAIN_PATTERN.test(value), {
    message: 'Enter a valid email domain such as superior.edu.pk.',
  });

/**
 * Validation rules shared by the full settings document and PATCH payloads.
 * These deliberately carry no defaults: defaults belong only to the full
 * document so a partial update can never invent values for omitted fields.
 */
const examPolicyFields = {
  /** Seconds allowed per question. Total time = this × question count. */
  examSecondsPerQuestion: z.coerce.number().int().min(5).max(600),
  examMaxAttempts: z.coerce.number().int().min(1).max(99),
  examPassPercentage: z.coerce.number().int().min(0).max(100),
  examLateGraceSeconds: z.coerce.number().int().min(0).max(300),
};

const examPolicyDefaults = {
  examSecondsPerQuestion: 60,
  examMaxAttempts: 3,
  examPassPercentage: 50,
  examLateGraceSeconds: 60,
};

/** Full document exam policy with defaults. */
export const ExamPolicySettingsSchema = z.object({
  examSecondsPerQuestion: examPolicyFields.examSecondsPerQuestion.default(
    examPolicyDefaults.examSecondsPerQuestion,
  ),
  examMaxAttempts: examPolicyFields.examMaxAttempts.default(examPolicyDefaults.examMaxAttempts),
  examPassPercentage: examPolicyFields.examPassPercentage.default(
    examPolicyDefaults.examPassPercentage,
  ),
  examLateGraceSeconds: examPolicyFields.examLateGraceSeconds.default(
    examPolicyDefaults.examLateGraceSeconds,
  ),
});

const rateLimitFields = {
  enabled: z.boolean(),
  windowMs: z.coerce.number().int().min(1_000).max(3_600_000),
  /** Per signed-in user (or per policy identity for anonymous routes). */
  max: z.coerce.number().int().min(1).max(100_000),
  /** Shared ceiling for every request from one IP, across all policies. */
  ipMax: z.coerce.number().int().min(1).max(100_000),
  /** Shared ceiling for all traffic in the rolling window. */
  overallMax: z.coerce.number().int().min(1).max(1_000_000),
  authMax: z.coerce.number().int().min(1).max(100_000),
  loginMax: z.coerce.number().int().min(1).max(100_000),
  submitMax: z.coerce.number().int().min(1).max(100_000),
};

const rateLimitDefaults = {
  enabled: true,
  windowMs: 60_000,
  max: 120,
  ipMax: 300,
  overallMax: 2_000,
  authMax: 30,
  loginMax: 30,
  submitMax: 10,
};

/** Full document: every field required after defaults are applied. */
export const RateLimitSettingsSchema = z.object({
  enabled: rateLimitFields.enabled.default(rateLimitDefaults.enabled),
  windowMs: rateLimitFields.windowMs.default(rateLimitDefaults.windowMs),
  max: rateLimitFields.max.default(rateLimitDefaults.max),
  ipMax: rateLimitFields.ipMax.default(rateLimitDefaults.ipMax),
  overallMax: rateLimitFields.overallMax.default(rateLimitDefaults.overallMax),
  authMax: rateLimitFields.authMax.default(rateLimitDefaults.authMax),
  loginMax: rateLimitFields.loginMax.default(rateLimitDefaults.loginMax),
  submitMax: rateLimitFields.submitMax.default(rateLimitDefaults.submitMax),
});

export const SecuritySettingsSchema = z.object({
  /**
   * Exact email domains that may use the platform. An empty list allows every
   * Google account; administrators always bypass the list.
   */
  allowedEmailDomains: z.array(EmailDomainSchema).max(100).default([]),
  /** Exam attempt policy managed from the admin dashboard. */
  examSecondsPerQuestion: examPolicyFields.examSecondsPerQuestion.default(
    examPolicyDefaults.examSecondsPerQuestion,
  ),
  examMaxAttempts: examPolicyFields.examMaxAttempts.default(examPolicyDefaults.examMaxAttempts),
  examPassPercentage: examPolicyFields.examPassPercentage.default(
    examPolicyDefaults.examPassPercentage,
  ),
  examLateGraceSeconds: examPolicyFields.examLateGraceSeconds.default(
    examPolicyDefaults.examLateGraceSeconds,
  ),
  rateLimit: RateLimitSettingsSchema,
});

/**
 * PATCH payload: a true deep partial. Omitted fields stay `undefined`, so the
 * service can merge them over the current stored settings without wiping the
 * allowlist or resetting rate limits to defaults.
 */
export const UpdateSecuritySettingsDTOSchema = z.object({
  allowedEmailDomains: z.array(EmailDomainSchema).max(100).optional(),
  examSecondsPerQuestion: examPolicyFields.examSecondsPerQuestion.optional(),
  examMaxAttempts: examPolicyFields.examMaxAttempts.optional(),
  examPassPercentage: examPolicyFields.examPassPercentage.optional(),
  examLateGraceSeconds: examPolicyFields.examLateGraceSeconds.optional(),
  rateLimit: z.object(rateLimitFields).partial().optional(),
});

export type SecuritySettings = z.infer<typeof SecuritySettingsSchema>;
export type UpdateSecuritySettingsDTO = z.infer<typeof UpdateSecuritySettingsDTOSchema>;
