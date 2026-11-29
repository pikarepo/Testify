import { z } from 'zod';

export const StartAttemptDTOSchema = z.object({
  questionCount: z.coerce.number().int().min(1).max(200).default(30),
  categoryIds: z.array(z.string().min(1).max(80)).max(30).optional(),
  subjectId: z.uuid().optional(),
  chapterId: z.uuid().optional(),
  topicIds: z.array(z.uuid()).max(30).optional(),
  /** Limits a self-started quiz to the subjects/chapters owned by this midterm. */
  midtermId: z.uuid().optional(),
  /** Admin-assigned quiz: the server resolves scope and length from it. */
  assignmentId: z.uuid().optional(),
});

export const SubmittedAnswerSchema = z.object({
  questionId: z.string().min(1),
  selectedOption: z.number().int().min(0).max(3).nullable(),
  timeSpentSeconds: z.number().int().min(0).max(86_400).default(0),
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

export type StartAttemptDTO = z.infer<typeof StartAttemptDTOSchema>;
export type SubmitAttemptDTO = z.infer<typeof SubmitAttemptDTOSchema>;
export type SaveProgressDTO = z.infer<typeof SaveProgressDTOSchema>;
export type ExtendAttemptDTO = z.infer<typeof ExtendAttemptDTOSchema>;
export type VoidAttemptDTO = z.infer<typeof VoidAttemptDTOSchema>;
