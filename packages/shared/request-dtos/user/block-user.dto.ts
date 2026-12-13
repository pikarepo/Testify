import { z } from 'zod';
import { booleanSchema, optionalReasonSchema } from '../../dtos';

export const blockUserDto = z.object({
  blocked: booleanSchema,
  reason: optionalReasonSchema,
});

export type blockUserType = z.infer<typeof blockUserDto>;
