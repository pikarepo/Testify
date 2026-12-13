import { z } from 'zod';

export const booleanQuerySchema = z.preprocess((value) => {
  if (typeof value === 'boolean') return value;
  if (typeof value !== 'string') return value;
  const normalized = value.trim().toLowerCase();
  if (normalized === '') return false;
  if (['true', '1', 'yes', 'on'].includes(normalized)) return true;
  if (['false', '0', 'no', 'off'].includes(normalized)) return false;
  return value;
}, z.boolean());
export const defaultBooleanQuerySchema = booleanQuerySchema.default(false);

export type booleanQueryType = z.infer<typeof booleanQuerySchema>;
export type defaultBooleanQueryType = z.infer<typeof defaultBooleanQuerySchema>;
