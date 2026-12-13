import { z } from 'zod';

export const titleSchema = z.string().trim().min(2).max(160);

export type titleType = z.infer<typeof titleSchema>;
