import { z } from 'zod';

export const longDescriptionSchema = z.string().trim().max(4_000);
export const defaultLongDescriptionSchema = longDescriptionSchema.default('');

export type longDescriptionType = z.infer<typeof longDescriptionSchema>;
export type defaultLongDescriptionType = z.infer<typeof defaultLongDescriptionSchema>;
