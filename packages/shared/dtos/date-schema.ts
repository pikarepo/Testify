import { z } from 'zod';

export const dateSchema = z.date();
export const optionalDateSchema = dateSchema.optional();
export const nullableOptionalDateSchema = dateSchema.nullable().optional();

export type dateType = z.infer<typeof dateSchema>;
export type optionalDateType = z.infer<typeof optionalDateSchema>;
export type nullableOptionalDateType = z.infer<typeof nullableOptionalDateSchema>;
