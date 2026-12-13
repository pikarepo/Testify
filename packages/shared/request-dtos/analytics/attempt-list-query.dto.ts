import { z } from 'zod';
import {
  defaultBooleanQuerySchema,
  defaultLimit20Schema,
  defaultPageSchema,
  optionalIdSchema,
} from '../../dtos';
import { optionalAttemptStatusSchema } from '../literals.dto';

export const attemptListQueryDto = z.object({
  page: defaultPageSchema,
  limit: defaultLimit20Schema,
  studentId: optionalIdSchema,
  status: optionalAttemptStatusSchema,
  includeVoided: defaultBooleanQuerySchema,
});

export type attemptListQueryType = z.infer<typeof attemptListQueryDto>;
