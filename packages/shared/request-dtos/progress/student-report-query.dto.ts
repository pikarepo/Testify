import { z } from 'zod';
import { optionalIdSchema } from '../../dtos';

export const studentReportQueryDto = z.object({
  midtermId: optionalIdSchema,
});

export type studentReportQueryType = z.infer<typeof studentReportQueryDto>;
