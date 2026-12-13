import { z } from 'zod';

export const timeSpentSchema = z.number().int().min(0).max(86_400);
export const defaultTimeSpentSchema = timeSpentSchema.default(0);

export type timeSpentType = z.infer<typeof timeSpentSchema>;
export type defaultTimeSpentType = z.infer<typeof defaultTimeSpentSchema>;
