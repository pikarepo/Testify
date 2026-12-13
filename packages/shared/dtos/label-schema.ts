import { z } from 'zod';

export const labelSchema = z.string().trim().max(100);
export const defaultLabelSchema = labelSchema.default('');
export const optionalLabelSchema = labelSchema.optional();

export type labelType = z.infer<typeof labelSchema>;
export type defaultLabelType = z.infer<typeof defaultLabelSchema>;
export type optionalLabelType = z.infer<typeof optionalLabelSchema>;
