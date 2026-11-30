import { z } from 'zod';

import { DifficultyModeSchema, QuestionTypeSchema } from './catalog';

export const PracticeQuerySchema = z.object({
  count: z.coerce.number().int().min(1).max(200).default(30),
  categories: z.string().max(500).optional(),
  subjectId: z.uuid().optional(),
  chapterId: z.uuid().optional(),
  topicIds: z.string().max(500).optional(),
  midtermId: z.uuid().optional(),
  /** Comma-separated question formats, e.g. `mcq,short_answer`. */
  questionKinds: z.string().max(60).optional(),
  /** Comma-separated question styles, e.g. `conceptual,scenario`. */
  types: z.string().max(80).optional(),
  /** Singular convenience alias for a single question style. */
  type: QuestionTypeSchema.optional(),
  difficultyMode: DifficultyModeSchema.default('mixed'),
});

export const BankStatsQuerySchema = z.object({
  subjectId: z.uuid().optional(),
});

export type PracticeQueryDTO = z.infer<typeof PracticeQuerySchema>;
export type BankStatsQueryDTO = z.infer<typeof BankStatsQuerySchema>;
