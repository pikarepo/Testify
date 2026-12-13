import { z } from 'zod';
import type { defaultPositionSchema } from './position-schema';

export const positiveQuantitySchema = z.number().int().min(0);

export const deafultPositiveQuantitySchema = positiveQuantitySchema.default(0);

export type positiveQuantityType = z.infer<typeof positiveQuantitySchema>;
export type deafultPositiveQuantityType = z.infer<typeof defaultPositionSchema>;
