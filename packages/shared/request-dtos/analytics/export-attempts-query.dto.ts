import { z } from 'zod';
import { defaultBooleanQuerySchema, optionalIdSchema } from '../../dtos';
import { optionalAttemptStatusSchema } from '../literals.dto';

export const exportAttemptsQueryDto = z.object({
  studentId: optionalIdSchema,
  status: optionalAttemptStatusSchema,
  includeVoided: defaultBooleanQuerySchema,
});

export type exportAttemptsQueryType = z.infer<typeof exportAttemptsQueryDto>;
