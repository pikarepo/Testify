import { z } from 'zod';
import { defaultOffsetSchema, defaultPaginationLimitSchema } from '../../dtos';

export const paginationQueryDto = z.object({
  limit: defaultPaginationLimitSchema,
  offset: defaultOffsetSchema,
});

export type paginationQueryType = z.infer<typeof paginationQueryDto>;
