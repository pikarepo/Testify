import { AgentScopeSchema, JobKindSchema, StudyContentItemSchema } from 'agent-protocol';
import { z } from 'zod';

const scopes = z.array(AgentScopeSchema).max(20).optional();

export const CreateAgentTokenDTOSchema = z.object({
  name: z.string().trim().min(2).max(80),
  /** Admin-only: issue a token for another user. */
  userId: z.uuid().optional(),
  scopes,
  /** Days until expiry; null means no expiry. Defaults to 90 days. */
  expiresInDays: z.number().int().min(1).max(3650).nullable().optional(),
});

export const RotateAgentTokenDTOSchema = z.object({
  expiresInDays: z.number().int().min(1).max(3650).nullable().optional(),
});

const structureSchema = z.object({
  subject: z.string().trim().min(1).max(200),
  midterm: z
    .object({ code: z.string().trim().min(1).max(30), name: z.string().trim().min(1).max(120) })
    .optional(),
  chapters: z
    .array(
      z.object({
        title: z.string().trim().min(2).max(160),
        weight: z.coerce.number().min(0).max(100),
        topics: z.array(
          z.object({
            title: z.string().trim().min(2).max(160),
            weight: z.coerce.number().min(0).max(100),
            target: z.coerce.number().int().min(0).max(5000),
          }),
        ),
      }),
    )
    .min(1)
    .max(200),
});

export const CreateGenerationJobDTOSchema = z
  .object({
    kind: JobKindSchema,
    subject: z.string().trim().min(1).max(200),
    /** Question jobs: canonical chapter/topic structure to fill in. */
    structure: structureSchema.optional(),
    /** Study-content jobs: the chapter the items attach to. */
    chapterId: z.uuid().optional(),
    instruction: z.string().trim().min(1).max(20_000),
    /** Optional extracted source text (e.g. from an uploaded PDF). */
    sourceText: z.string().max(2_000_000).optional(),
    provider: z.string().trim().min(1).max(80).optional(),
    model: z.string().trim().min(1).max(120).optional(),
    maxAttempts: z.coerce.number().int().min(1).max(10).default(3),
    idempotencyKey: z.string().trim().min(1).max(200).optional(),
    /**
     * Admin only: `catalog` imports into the shared catalog. Everyone else is
     * forced to `private` regardless of what the body says.
     */
    visibility: z.enum(['catalog', 'private']).optional(),
  })
  .superRefine((input, ctx) => {
    if (input.kind === 'questions' && !input.structure) {
      ctx.addIssue({
        code: 'custom',
        path: ['structure'],
        message: 'Question jobs need the canonical chapter/topic structure.',
      });
    }
    if (input.kind === 'study_content' && !input.chapterId) {
      ctx.addIssue({
        code: 'custom',
        path: ['chapterId'],
        message: 'Study-content jobs need the target chapterId.',
      });
    }
  });

export const GenerationJobListQuerySchema = z.object({
  status: z.string().trim().max(40).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
});

export const ReviewGenerationJobDTOSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

export const UpdateAgentPolicyDTOSchema = z.object({
  userJobsRequireApproval: z.boolean().optional(),
  minQuestionsPerJob: z.coerce.number().int().min(0).max(10_000).optional(),
  maxQuestionsPerJob: z.coerce.number().int().min(1).max(10_000).optional(),
  userMaxQuestionsPerJob: z.coerce.number().int().min(1).max(10_000).optional(),
  studentDailyJobQuota: z.coerce.number().int().min(0).max(1_000).optional(),
  adminDailyJobQuota: z.coerce.number().int().min(0).max(10_000).optional(),
  studentMaxConcurrentJobs: z.coerce.number().int().min(1).max(50).optional(),
  adminMaxConcurrentJobs: z.coerce.number().int().min(1).max(500).optional(),
  allowedProviders: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
  studentProviders: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
  maxPayloadChars: z.coerce.number().int().min(1_000).max(50_000_000).optional(),
});

/** Verifies the study-content payload shape before anything is imported. */
export const StudyContentPayloadForImportSchema = z.object({
  items: z.array(StudyContentItemSchema).min(1).max(200),
});

export type CreateAgentTokenDTO = z.infer<typeof CreateAgentTokenDTOSchema>;
export type CreateGenerationJobDTO = z.infer<typeof CreateGenerationJobDTOSchema>;
export type GenerationJobListQueryDTO = z.infer<typeof GenerationJobListQuerySchema>;
export type UpdateAgentPolicyDTO = z.infer<typeof UpdateAgentPolicyDTOSchema>;
