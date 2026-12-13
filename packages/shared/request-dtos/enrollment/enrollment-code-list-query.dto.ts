import { z } from 'zod';
import { optionalIdSchema } from '../../dtos';

export const enrollmentCodeListQueryDto = z.object({
  classId: optionalIdSchema,
});

export type enrollmentCodeListQueryType = z.infer<typeof enrollmentCodeListQueryDto>;
