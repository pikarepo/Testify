import { z } from 'zod';

const DOMAIN_PATTERN =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

export const EmailDomainSchema = z
  .string()
  .trim()
  .min(1)
  .max(253)
  .transform((value) => value.toLowerCase().replace(/^@/, ''))
  .refine((value) => DOMAIN_PATTERN.test(value), {
    message: 'Enter a valid email domain such as superior.edu.pk.',
  });

export const RateLimitSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  windowMs: z.coerce.number().int().min(1_000).max(3_600_000).default(60_000),
  /** Per signed-in user (or per policy identity for anonymous routes). */
  max: z.coerce.number().int().min(1).max(100_000).default(120),
  /** Shared ceiling for every request from one IP, across all policies. */
  ipMax: z.coerce.number().int().min(1).max(100_000).default(300),
  /** Shared ceiling for all traffic in the rolling window. */
  overallMax: z.coerce.number().int().min(1).max(1_000_000).default(2_000),
  authMax: z.coerce.number().int().min(1).max(100_000).default(30),
  submitMax: z.coerce.number().int().min(1).max(100_000).default(10),
});

export const SecuritySettingsSchema = z.object({
  /**
   * Exact email domains that may use the platform. An empty list allows every
   * Google account; administrators always bypass the list.
   */
  allowedEmailDomains: z.array(EmailDomainSchema).max(100).default([]),
  rateLimit: RateLimitSettingsSchema,
});

export const UpdateSecuritySettingsDTOSchema = SecuritySettingsSchema;

export type SecuritySettings = z.infer<typeof SecuritySettingsSchema>;
export type UpdateSecuritySettingsDTO = z.infer<typeof UpdateSecuritySettingsDTOSchema>;
