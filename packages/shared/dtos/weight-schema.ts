import { z } from 'zod';

export const weightSchema = z.coerce.number().min(0).max(100);
export const defaultWeightSchema = weightSchema.default(0);

export type weightType = z.infer<typeof weightSchema>;
export type defaultWeightType = z.infer<typeof defaultWeightSchema>;
