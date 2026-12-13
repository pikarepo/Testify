import { z } from 'zod';
import { optionalIdSchema } from '../../dtos';

export const bankStatsQueryDto = z.object({
  subjectId: optionalIdSchema,
});

export type bankStatsQueryType = z.infer<typeof bankStatsQueryDto>;
