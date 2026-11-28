import { z } from 'zod';

export const RefreshSessionDTOSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required'),
});

export const UserRoleSchema = z.enum(['student', 'admin']);
export const SetRoleDTOSchema = z.object({
  role: UserRoleSchema,
});

export const BlockUserDTOSchema = z.object({
  blocked: z.boolean(),
  reason: z.string().trim().max(500).optional(),
});

export const UpdateUserDTOSchema = z
  .object({
    fullName: z.string().trim().min(2).max(120).optional(),
    role: UserRoleSchema.optional(),
    classId: z.uuid().nullable().optional(),
    semesterId: z.uuid().nullable().optional(),
  })
  .refine((input) => Object.keys(input).length > 0, {
    message: 'Provide at least one field to update',
  });

export type SetRoleDTO = z.infer<typeof SetRoleDTOSchema>;
export type UpdateUserDTO = z.infer<typeof UpdateUserDTOSchema>;
