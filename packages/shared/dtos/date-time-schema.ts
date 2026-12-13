import { z } from 'zod';

export const dateTimeSchema = z.iso.datetime();
export const optionalDateTimeSchema = dateTimeSchema.optional();
export const nullableOptionalDateTimeSchema = dateTimeSchema.nullable().optional();

export type dateTimeType = z.infer<typeof dateTimeSchema>;
export type optionalDateTimeType = z.infer<typeof optionalDateTimeSchema>;
export type nullableOptionalDateTimeType = z.infer<typeof nullableOptionalDateTimeSchema>;

export const nullableDueAtSchema = dateTimeSchema.nullable().optional();

export type nullableDueAtType = z.infer<typeof nullableDueAtSchema>;
