import { z } from 'zod';
import {
  defaultLongDescriptionSchema,
  defaultPositionSchema,
  idSchema,
  longDescriptionSchema,
  optionalIdSchema,
  positionSchema,
  titleSchema,
  weightSchema,
} from '../../dtos';
import { hasAtLeastOneField } from '../../lib/validations';
import { paginationQueryDto } from './pagination-query.dto';

export const chapterCreateDto = z.object({
  subjectId: idSchema,
  title: titleSchema,
  description: defaultLongDescriptionSchema,
  position: defaultPositionSchema,
  weightPercent: weightSchema,
});

export const chapterUpdateFields = ['title', 'description', 'position', 'weightPercent'] as const;

const updateFieldSchema = z.object({
  title: titleSchema.optional(),
  description: longDescriptionSchema.optional(),
  position: positionSchema.optional(),
  weightPercent: weightSchema.optional(),
});

export const chapterUpdateDto = updateFieldSchema.refine(
  hasAtLeastOneField,
  'Provide at least one field to update',
);

export const chapterListQueryDto = paginationQueryDto.extend({
  subjectId: optionalIdSchema,
});

export type chapterCreateType = z.infer<typeof chapterCreateDto>;
export type chapterUpdateType = z.infer<typeof chapterUpdateDto>;
export type chapterListQueryType = z.infer<typeof chapterListQueryDto>;
