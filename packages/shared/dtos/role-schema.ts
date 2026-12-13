import { z } from 'zod';

import { ROLES } from '../literals';

export const roleSchema = z.enum(ROLES);
export const optionalRoleSchema = roleSchema.optional();

export type roleType = z.infer<typeof roleSchema>;
export type optionalRoleType = z.infer<typeof optionalRoleSchema>;
