import { z } from 'zod';

export const reasonSchema = z.string().trim().min(3).max(500);

export type reasonType = z.infer<typeof reasonSchema>;
