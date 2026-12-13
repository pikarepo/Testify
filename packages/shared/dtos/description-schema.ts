import { z } from 'zod';

export const descriptionSchema = z.string().trim().max(500);
export const defaultDescriptionSchema = descriptionSchema.default('');

export type descriptionType = z.infer<typeof descriptionSchema>;
export type defaultDescriptionType = z.infer<typeof defaultDescriptionSchema>;
