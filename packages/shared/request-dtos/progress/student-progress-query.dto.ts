import { z } from 'zod';
import { optionalCsvListSchema, optionalIdSchema } from '../../dtos';
import { uniqueCsvList } from '../../lib/validations';

export const studentProgressQueryDto = z.object({
  midtermId: optionalIdSchema.describe(
    'Admin-only filter for /students/:studentId/progress; ignored by /me/progress.',
  ),
  subjectIds: optionalCsvListSchema.refine(uniqueCsvList, 'subjectIds must be unique'),
});

export type studentProgressQueryType = z.infer<typeof studentProgressQueryDto>;
