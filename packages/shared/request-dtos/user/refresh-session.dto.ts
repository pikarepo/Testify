import { z } from 'zod';
import { tokenSchema } from '../../dtos';

export const refreshSessionDto = z.object({
  refreshToken: tokenSchema,
});

export type refreshSessionType = z.infer<typeof refreshSessionDto>;
