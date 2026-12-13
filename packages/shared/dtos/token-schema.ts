import { z } from 'zod';

export const tokenSchema = z.string().min(1, 'A token is required');

export type tokenType = z.infer<typeof tokenSchema>;
