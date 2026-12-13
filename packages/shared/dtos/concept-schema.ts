import { z } from 'zod';

export const conceptSchema = z.string().trim().max(120);
export const defaultConceptSchema = conceptSchema.default('');

export type conceptType = z.infer<typeof conceptSchema>;
export type defaultConceptType = z.infer<typeof defaultConceptSchema>;
