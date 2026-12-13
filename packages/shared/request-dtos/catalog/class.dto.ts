import { z } from 'zod';
import { codeSchema, idSchema, nameSchema, optionalBooleanSchema } from '../../dtos';
import { hasAtLeastOneField } from '../../lib/validations';

export const classCreateDto = z.object({
  code: codeSchema,
  name: nameSchema,
  semesterId: idSchema,
});

export const classUpdateDto = classCreateDto
  .partial()
  .extend({
    isActive: optionalBooleanSchema,
  })
  .refine(hasAtLeastOneField, 'Provide at least one field to update');

export const assignSubjectDto = z.object({
  classId: idSchema,
});

export type classCreateType = z.infer<typeof classCreateDto>;
export type classUpdateType = z.infer<typeof classUpdateDto>;
export type assignSubjectType = z.infer<typeof assignSubjectDto>;
