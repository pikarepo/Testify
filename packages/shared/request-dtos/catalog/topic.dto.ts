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

export const topicCreateDto = z.object({
  chapterId: idSchema,
  title: titleSchema,
  description: defaultLongDescriptionSchema,
  position: defaultPositionSchema,
  weightPercent: weightSchema,
});

export const topicUpdateFields = ['title', 'description', 'position', 'weightPercent'] as const;

const updateFieldSchema = z.object({
  title: titleSchema.optional(),
  description: longDescriptionSchema.optional(),
  position: positionSchema.optional(),
  weightPercent: weightSchema.optional(),
});

export const topicUpdateDto = updateFieldSchema.refine(
  hasAtLeastOneField,
  'Provide at least one field to update',
);

export const topicListQueryDto = paginationQueryDto.extend({
  chapterId: optionalIdSchema,
  subjectId: optionalIdSchema,
});

export type topicCreateType = z.infer<typeof topicCreateDto>;
export type topicUpdateType = z.infer<typeof topicUpdateDto>;
export type topicListQueryType = z.infer<typeof topicListQueryDto>;
