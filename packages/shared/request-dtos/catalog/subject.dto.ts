import { z } from 'zod';
import {
  defaultDescriptionSchema,
  descriptionSchema,
  nameSchema,
  optionalBooleanSchema,
  optionalNameSchema,
  optionalSlugSchema,
  slugSchema,
} from '../../dtos';
import { hasAtLeastOneField } from '../../lib/validations';

export const subjectCreateDto = z.object({
  slug: slugSchema,
  name: nameSchema,
  description: defaultDescriptionSchema,
});

export const subjectUpdateFields = ['slug', 'name', 'description', 'isActive'] as const;

const updateFieldSchema = z.object({
  slug: optionalSlugSchema,
  name: optionalNameSchema,
  description: descriptionSchema.optional(),
  isActive: optionalBooleanSchema,
});

export const subjectUpdateDto = updateFieldSchema.refine(
  hasAtLeastOneField,
  'Provide at least one field to update',
);

export type subjectCreateType = z.infer<typeof subjectCreateDto>;
export type subjectUpdateType = z.infer<typeof subjectUpdateDto>;
