import { z } from 'zod';
import {
  defaultLabelSchema,
  idSchema,
  nullableOptionalDateTimeSchema,
  optionalMaxUsesSchema,
} from '../../dtos';

export const enrollmentCodeSchema = z
  .string()
  .trim()
  .min(6)
  .max(40)
  .regex(/^[A-Za-z0-9-]+$/, 'Use letters, digits and dashes only');
export const optionalEnrollmentCodeSchema = enrollmentCodeSchema.optional();

export type enrollmentCodeType = z.infer<typeof enrollmentCodeSchema>;
export type optionalEnrollmentCodeType = z.infer<typeof optionalEnrollmentCodeSchema>;

export const enrollmentCodeCreateDto = z.object({
  classId: idSchema,

  code: optionalEnrollmentCodeSchema,
  label: defaultLabelSchema,
  expiresAt: nullableOptionalDateTimeSchema,
  maxUses: optionalMaxUsesSchema,
});

export type enrollmentCodeCreateType = z.infer<typeof enrollmentCodeCreateDto>;

export type enrollmentCodeCreateInput = z.input<typeof enrollmentCodeCreateDto>;
