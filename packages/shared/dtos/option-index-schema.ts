import { z } from 'zod';

export const optionIndexSchema = z.number().int().min(0).max(3);
export const nullableDefaultOptionIndexSchema = optionIndexSchema.nullable().default(null);

export type optionIndexType = z.infer<typeof optionIndexSchema>;
export type nullableDefaultOptionIndexType = z.infer<typeof nullableDefaultOptionIndexSchema>;

export const nullableOptionalOptionIndexSchema = optionIndexSchema.nullable().optional();
export type nullableOptionalOptionIndexType = z.infer<typeof nullableOptionalOptionIndexSchema>;

export const nullableOptionIndexSchema = optionIndexSchema.nullable();
export type nullableOptionIndexType = z.infer<typeof nullableOptionIndexSchema>;
