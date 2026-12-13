import { z } from 'zod';
import { coerceIntSchema } from '../../dtos';

export const extendAttemptDto = z.object({
  minutes: coerceIntSchema.min(1).max(180),
});

export type extendAttemptType = z.infer<typeof extendAttemptDto>;
