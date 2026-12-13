import { z } from 'zod';

export const expectedAnswerSchema = z.string().trim().max(2000);
export const optionalExpectedAnswerSchema = expectedAnswerSchema.nullable().optional();

export type expectedAnswerType = z.infer<typeof expectedAnswerSchema>;
export type optionalExpectedAnswerType = z.infer<typeof optionalExpectedAnswerSchema>;
