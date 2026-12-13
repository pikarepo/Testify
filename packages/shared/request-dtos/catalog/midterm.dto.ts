import { z } from 'zod';
import {
  booleanSchema,
  codeSchema,
  coerceIntSchema,
  defaultEmptyChapterIdsSchema,
  defaultEmptySubjectIdsSchema,
  defaultImportPositionSchema,
  defaultTrueBooleanSchema,
  idSchema,
  nameSchema,
  optionalIdSchema,
} from '../../dtos';
import { hasAtLeastOneField, validateUniqueReferences } from '../../lib/validations';

const MidtermBaseSchema = z.object({
  semesterId: idSchema,
  code: codeSchema,
  name: nameSchema,
  position: coerceIntSchema.min(0).max(100),
  isActive: booleanSchema,
  subjectIds: z
    .array(idSchema)
    .max(100)
    .refine(validateUniqueReferences, 'subjectIds must be unique'),
  chapterIds: z
    .array(idSchema)
    .max(1000)
    .refine(validateUniqueReferences, 'chapterIds must be unique'),
});

export const midtermCreateDto = MidtermBaseSchema.extend({
  position: defaultImportPositionSchema,
  isActive: defaultTrueBooleanSchema,
  subjectIds: defaultEmptySubjectIdsSchema,
  chapterIds: defaultEmptyChapterIdsSchema,
});

export const midtermUpdateDto = MidtermBaseSchema.partial().refine(
  hasAtLeastOneField,
  'Provide at least one field to update',
);

export const midtermListQueryDto = z.object({
  semesterId: optionalIdSchema,
  classId: optionalIdSchema,
});

export type midtermCreateType = z.infer<typeof midtermCreateDto>;
export type midtermUpdateType = z.infer<typeof midtermUpdateDto>;
export type midtermListQueryType = z.infer<typeof midtermListQueryDto>;
