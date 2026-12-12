import { z } from 'zod';

import { DifficultyModeSchema, QuestionKindSchema, QuestionTypeSchema } from './catalog';

export const StartAttemptDTOSchema = z.object({
  questionCount: z.coerce.number().int().min(1).max(200).default(30),
  categoryIds: z.array(z.string().min(1).max(80)).max(30).optional(),
  subjectId: z.uuid().optional(),
  chapterId: z.uuid().optional(),
  topicIds: z.array(z.uuid()).max(30).optional(),
  /** Answer formats allowed in the generated attempt (at most three, unique). */
  questionKinds: z
    .array(QuestionKindSchema)
    .max(3)
    .refine((kinds) => new Set(kinds).size === kinds.length, 'questionKinds must be unique')
    .optional(),
  /** Question styles allowed in the generated attempt (at most five, unique). */
  types: z
    .array(QuestionTypeSchema)
    .max(5)
    .refine((types) => new Set(types).size === types.length, 'types must be unique')
    .optional(),
  difficultyMode: DifficultyModeSchema.default('mixed'),
  /** Limits a self-started quiz to the subjects/chapters owned by this midterm. */
  midtermId: z.uuid().optional(),
  /** Admin-assigned quiz: the server resolves scope and length from it. */
  assignmentId: z.uuid().optional(),
  /** Required only when the assignment has an access password set. */
  assignmentPassword: z.string().max(200).optional(),
});

export const SubmittedAnswerSchema = z
  .object({
    questionId: z.string().min(1),
    /** MCQ choice; text answers may omit it (normalised to null). */
    selectedOption: z.number().int().min(0).max(3).nullable().default(null),
    /** Written answer for short/long answer questions. */
    answerText: z.string().trim().max(4000).nullable().optional(),
    timeSpentSeconds: z.number().int().min(0).max(86_400).default(0),
  })
  .superRefine((answer, ctx) => {
    const hasSelection = typeof answer.selectedOption === 'number';
    const hasText = typeof answer.answerText === 'string' && answer.answerText.trim().length > 0;

    // Unanswered items are valid for every question kind, and a written answer
    // may omit selectedOption entirely. A single answer must use one channel.
    if (hasSelection && hasText) {
      ctx.addIssue({
        code: 'custom',
        path: ['answerText'],
        message: 'Provide either selectedOption or answerText, not both.',
      });
    }
  });

export const SubmitAttemptDTOSchema = z.object({
  answers: z.array(SubmittedAnswerSchema).max(200),
});

export const SaveProgressDTOSchema = z.object({
  answers: z.array(SubmittedAnswerSchema).max(200),
  /**
   * Optional etag from the caller's last successful save. When supplied, the
   * repository also applies a monotonic `updated_at > savedAt` guard (once that
   * column is present); the draft compare-and-set guard always applies.
   */
  savedAt: z.iso.datetime().optional(),
});

export const ExtendAttemptDTOSchema = z.object({
  minutes: z.coerce.number().int().min(1).max(180),
});

export const VoidAttemptDTOSchema = z.object({
  reason: z.string().trim().min(3).max(500).optional(),
});

/** Teacher review of a written answer, in marks out of 100. */
export const ReviewResponseDTOSchema = z.object({
  awardedMarks: z.number().min(0).max(100),
  feedback: z.string().trim().max(500).optional(),
});

export type StartAttemptDTO = z.infer<typeof StartAttemptDTOSchema>;
export type SubmittedAnswerDTO = z.infer<typeof SubmittedAnswerSchema>;
export type SubmitAttemptDTO = z.infer<typeof SubmitAttemptDTOSchema>;
export type SaveProgressDTO = z.infer<typeof SaveProgressDTOSchema>;
export type ExtendAttemptDTO = z.infer<typeof ExtendAttemptDTOSchema>;
export type VoidAttemptDTO = z.infer<typeof VoidAttemptDTOSchema>;
export type ReviewResponseDTO = z.infer<typeof ReviewResponseDTOSchema>;
