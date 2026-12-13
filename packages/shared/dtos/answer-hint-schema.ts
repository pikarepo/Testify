import { z } from 'zod';

export const answerHintSchema = z.string().trim().max(500);
export const optionalAnswerHintSchema = answerHintSchema.nullable().optional();

export type answerHintType = z.infer<typeof answerHintSchema>;
export type optionalAnswerHintType = z.infer<typeof optionalAnswerHintSchema>;
