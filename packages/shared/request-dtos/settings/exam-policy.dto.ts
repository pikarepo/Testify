import { z } from 'zod';
import {
  coerceIntSchema,
  defaultExamLateGraceSchema,
  defaultExamMaxAttemptsSchema,
  defaultExamPassPctSchema,
  defaultExamSecondsSchema,
} from '../../dtos';

export const examPolicyFields = {
  examSecondsPerQuestion: coerceIntSchema.min(5).max(600),
  examMaxAttempts: coerceIntSchema.min(1).max(99),
  examPassPercentage: coerceIntSchema.min(0).max(100),
  examLateGraceSeconds: coerceIntSchema.min(0).max(300),
};

export const examPolicyDefaults = {
  examSecondsPerQuestion: 60,
  examMaxAttempts: 3,
  examPassPercentage: 50,
  examLateGraceSeconds: 60,
};

export const examPolicySettingsDto = z.object({
  examSecondsPerQuestion: defaultExamSecondsSchema,
  examMaxAttempts: defaultExamMaxAttemptsSchema,
  examPassPercentage: defaultExamPassPctSchema,
  examLateGraceSeconds: defaultExamLateGraceSchema,
});

export type ExamPolicySettings = z.infer<typeof examPolicySettingsDto>;
export type examPolicySettingsType = z.infer<typeof examPolicySettingsDto>;
