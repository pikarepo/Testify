import { z } from 'zod';

export const searchSchema = z.string().trim().max(100);
export const optionalSearchSchema = searchSchema.optional();

export type searchType = z.infer<typeof searchSchema>;
export type optionalSearchType = z.infer<typeof optionalSearchSchema>;
