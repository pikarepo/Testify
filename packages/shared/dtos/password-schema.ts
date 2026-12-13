import { z } from 'zod';

export const passwordSchema = z.string().trim().max(200);
export const optionalPasswordSchema = passwordSchema.nullable().optional();

export type passwordType = z.infer<typeof passwordSchema>;
export type optionalPasswordType = z.infer<typeof optionalPasswordSchema>;
