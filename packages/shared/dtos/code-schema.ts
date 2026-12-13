import { z } from 'zod';

export const codeSchema = z
  .string()
  .trim()
  .min(2)
  .max(40)
  .regex(/^[a-z0-9-]+$/, 'Use a lowercase slug code');
export const optionalCodeSchema = codeSchema.optional();

export type codeType = z.infer<typeof codeSchema>;
export type optionalCodeType = z.infer<typeof optionalCodeSchema>;
