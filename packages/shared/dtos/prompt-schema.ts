import { z } from 'zod';

export const promptSchema = z.string().trim().min(1).max(600);

export type promptType = z.infer<typeof promptSchema>;
