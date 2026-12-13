import { z } from 'zod';
import { roleSchema } from '../../dtos';

export const setRoleDto = z.object({
  role: roleSchema,
});

export type setRoleType = z.infer<typeof setRoleDto>;
