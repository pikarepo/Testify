import { z } from 'zod';
import { nullableOptionalIdSchema, optionalNameSchema, optionalRoleSchema } from '../../dtos';
import { hasAtLeastOneField } from '../../lib/validations';

export const updateUserDto = z
  .object({
    fullName: optionalNameSchema,
    role: optionalRoleSchema,
    classId: nullableOptionalIdSchema,
    semesterId: nullableOptionalIdSchema,
  })
  .refine(hasAtLeastOneField, 'Provide at least one field to update');

export type updateUserType = z.infer<typeof updateUserDto>;
