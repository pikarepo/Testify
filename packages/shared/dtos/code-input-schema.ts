import { z } from 'zod';

export const codeInputSchema = z.string().trim().min(4, 'Enter your class enrollment code').max(64);

export type codeInputType = z.infer<typeof codeInputSchema>;
