import { z } from 'zod';

export const coerceIntSchema = z.coerce.number().int();
export const optionalNullableCoerceIntSchema = coerceIntSchema.nullable().optional();

export type coerceIntType = z.infer<typeof coerceIntSchema>;
export type optionalNullableCoerceIntType = z.infer<typeof optionalNullableCoerceIntSchema>;

export const defaultImportPositionSchema = coerceIntSchema.min(0).max(100).default(0);

export type defaultImportPositionType = z.infer<typeof defaultImportPositionSchema>;

export const optionalImportPositionSchema = coerceIntSchema.min(0).max(100).optional();
export type optionalImportPositionType = z.infer<typeof optionalImportPositionSchema>;

export const optionalImportPosition10kSchema = coerceIntSchema.min(0).max(10_000).optional();
export type optionalImportPosition10kType = z.infer<typeof optionalImportPosition10kSchema>;

export const defaultPageSchema = coerceIntSchema.min(1).default(1);
export type defaultPageType = z.infer<typeof defaultPageSchema>;

export const defaultLimit20Schema = coerceIntSchema.min(1).max(100).default(20);
export type defaultLimit20Type = z.infer<typeof defaultLimit20Schema>;

export const defaultPaginationLimitSchema = coerceIntSchema.min(1).max(2_000).default(1_000);
export type defaultPaginationLimitType = z.infer<typeof defaultPaginationLimitSchema>;

export const defaultOffsetSchema = coerceIntSchema.min(0).max(1_000_000).default(0);
export type defaultOffsetType = z.infer<typeof defaultOffsetSchema>;

export const nullableOptionalMaxAttemptsSchema = coerceIntSchema
  .min(1)
  .max(50)
  .nullable()
  .optional();
export type nullableOptionalMaxAttemptsType = z.infer<typeof nullableOptionalMaxAttemptsSchema>;

export const defaultWindowMsSchema = coerceIntSchema.min(1_000).max(3_600_000).default(60_000);
export type defaultWindowMsType = z.infer<typeof defaultWindowMsSchema>;

export const defaultRateMaxSchema = coerceIntSchema.min(1).max(100_000).default(120);
export type defaultRateMaxType = z.infer<typeof defaultRateMaxSchema>;

export const defaultRateIpMaxSchema = coerceIntSchema.min(1).max(100_000).default(300);
export type defaultRateIpMaxType = z.infer<typeof defaultRateIpMaxSchema>;

export const defaultRateOverallMaxSchema = coerceIntSchema.min(1).max(1_000_000).default(2_000);
export type defaultRateOverallMaxType = z.infer<typeof defaultRateOverallMaxSchema>;

export const defaultRateAuthMaxSchema = coerceIntSchema.min(1).max(100_000).default(30);
export type defaultRateAuthMaxType = z.infer<typeof defaultRateAuthMaxSchema>;

export const defaultRateLoginMaxSchema = coerceIntSchema.min(1).max(100_000).default(30);
export type defaultRateLoginMaxType = z.infer<typeof defaultRateLoginMaxSchema>;

export const defaultRateSubmitMaxSchema = coerceIntSchema.min(1).max(100_000).default(10);
export type defaultRateSubmitMaxType = z.infer<typeof defaultRateSubmitMaxSchema>;

export const defaultExamSecondsSchema = coerceIntSchema.min(5).max(600).default(60);
export type defaultExamSecondsType = z.infer<typeof defaultExamSecondsSchema>;

export const defaultExamMaxAttemptsSchema = coerceIntSchema.min(1).max(99).default(3);
export type defaultExamMaxAttemptsType = z.infer<typeof defaultExamMaxAttemptsSchema>;

export const defaultExamPassPctSchema = coerceIntSchema.min(0).max(100).default(50);
export type defaultExamPassPctType = z.infer<typeof defaultExamPassPctSchema>;

export const defaultExamLateGraceSchema = coerceIntSchema.min(0).max(300).default(60);
export type defaultExamLateGraceType = z.infer<typeof defaultExamLateGraceSchema>;
