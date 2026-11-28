import { z } from 'zod';

export const SecuritySettingsSchema = z.object({
  allowedEmailDomains: z.array(z.string()).default([]),
  adminBootstrapEmails: z.array(z.string()).default([]),
  examDurationMinutes: z.number().int().min(1).max(480).default(45),
  examMaxAttempts: z.number().int().min(1).max(99).default(3),
  examPassPercentage: z.number().int().min(0).max(100).default(50),
  examLateGraceSeconds: z.number().int().min(0).max(300).default(60),
});

export type SecuritySettings = z.infer<typeof SecuritySettingsSchema>;
