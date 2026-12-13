import { z } from 'zod';
import { optionalReasonSchema } from '../../dtos';

export const voidAttemptDto = z.object({
  reason: optionalReasonSchema,
});

export type voidAttemptType = z.infer<typeof voidAttemptDto>;
