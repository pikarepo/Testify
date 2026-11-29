import { z } from 'zod';

export const PracticeQuerySchema = z.object({
  count: z.coerce.number().int().min(1).max(200).default(30),
  categories: z.string().max(500).optional(),
  subjectId: z.uuid().optional(),
  chapterId: z.uuid().optional(),
  topicIds: z.string().max(500).optional(),
  midtermId: z.uuid().optional(),
});

export const BankStatsQuerySchema = z.object({
  subjectId: z.uuid().optional(),
});

export type PracticeQueryDTO = z.infer<typeof PracticeQuerySchema>;
