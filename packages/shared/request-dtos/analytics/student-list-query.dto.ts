import { z } from 'zod';
import { defaultLimit20Schema, defaultPageSchema, optionalSearchSchema } from '../../dtos';

export const studentListQueryDto = z.object({
  page: defaultPageSchema,
  limit: defaultLimit20Schema,
  search: optionalSearchSchema,
});

export type studentListQueryType = z.infer<typeof studentListQueryDto>;
