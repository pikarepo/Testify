import { z } from 'zod';

export const optionsSchema = z.array(z.string().trim().min(1).max(200)).max(4);
export const optionalOptionsSchema = optionsSchema.optional();

export type optionsType = z.infer<typeof optionsSchema>;
export type optionalOptionsType = z.infer<typeof optionalOptionsSchema>;
