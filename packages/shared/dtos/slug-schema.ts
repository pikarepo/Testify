import { z } from 'zod';

export const slugSchema = z
  .string()
  .trim()
  .min(2)
  .max(80)
  .regex(/^[a-z0-9-]+$/, 'Use a lowercase slug');
export const optionalSlugSchema = slugSchema.optional();

export type Slug = z.infer<typeof slugSchema>;

export type slugType = Slug;
export type optionalSlugType = z.infer<typeof optionalSlugSchema>;
