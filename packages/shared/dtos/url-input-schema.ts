import { z } from 'zod';

export const urlInputSchema = z.string().trim().max(2000);
export const optionalUrlInputSchema = urlInputSchema.optional();

export type urlInputType = z.infer<typeof urlInputSchema>;
export type optionalUrlInputType = z.infer<typeof optionalUrlInputSchema>;
