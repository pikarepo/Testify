import { z } from 'zod';

export const percentageSchema = z.number().min(0).max(100);

export type percentageType = z.infer<typeof percentageSchema>;
