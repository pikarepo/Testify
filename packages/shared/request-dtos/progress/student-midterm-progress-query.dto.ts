import { z } from 'zod';
import { idSchema, optionalCsvListSchema } from '../../dtos';
import { uniqueCsvList } from '../../lib/validations';

export const studentMidtermProgressQueryDto = z.object({
  midtermId: idSchema,

  subjectIds: optionalCsvListSchema.refine(uniqueCsvList, 'subjectIds must be unique'),
});

export type studentMidtermProgressQueryType = z.infer<typeof studentMidtermProgressQueryDto>;
