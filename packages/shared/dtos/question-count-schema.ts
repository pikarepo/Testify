import type { z } from 'zod';

import { coerceIntSchema } from './coerce-int-schema';

export const DEFAULT_QUESTION_COUNT = 30;

export const questionCountSchema = coerceIntSchema.min(1).max(200);
export const defaultQuestionCountSchema = questionCountSchema.default(DEFAULT_QUESTION_COUNT);

export type questionCountType = z.infer<typeof questionCountSchema>;
export type defaultQuestionCountType = z.infer<typeof defaultQuestionCountSchema>;
