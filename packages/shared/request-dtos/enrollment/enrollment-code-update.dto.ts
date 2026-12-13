import { z } from 'zod';
import {
  nullableOptionalDateTimeSchema,
  optionalBooleanSchema,
  optionalLabelSchema,
  optionalMaxUsesSchema,
} from '../../dtos';
import { hasAtLeastOneField } from '../../lib/validations';

export const enrollmentCodeUpdateDto = z
  .object({
    label: optionalLabelSchema,
    isActive: optionalBooleanSchema,
    expiresAt: nullableOptionalDateTimeSchema,
    maxUses: optionalMaxUsesSchema,
  })
  .refine(hasAtLeastOneField, 'Provide at least one field to update');

export type enrollmentCodeUpdateType = z.infer<typeof enrollmentCodeUpdateDto>;

export type enrollmentCodeUpdateInput = z.input<typeof enrollmentCodeUpdateDto>;
