import { z } from 'zod';

export const booleanSchema = z.boolean();
export const optionalBooleanSchema = booleanSchema.optional();

export type booleanType = z.infer<typeof booleanSchema>;
export type optionalBooleanType = z.infer<typeof optionalBooleanSchema>;

export const defaultTrueBooleanSchema = booleanSchema.default(true);

export type defaultTrueBooleanType = z.infer<typeof defaultTrueBooleanSchema>;
