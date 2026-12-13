import { z } from 'zod';

export const answerTextSchema = z.string().trim().max(4000);
export const optionalAnswerTextSchema = answerTextSchema.nullable().optional();

export type answerTextType = z.infer<typeof answerTextSchema>;
export type optionalAnswerTextType = z.infer<typeof optionalAnswerTextSchema>;
