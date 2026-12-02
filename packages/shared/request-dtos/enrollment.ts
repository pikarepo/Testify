import { z } from 'zod';

/** Students may type spaces and dashes; the API normalizes before lookup. */
export const VerifyEnrollmentCodeDTOSchema = z.object({
  code: z.string().trim().min(4, 'Enter your class enrollment code').max(64),
});

export const EnrollmentCodeCreateDTOSchema = z.object({
  classId: z.uuid(),
  /** Omit to let the server generate an unguessable code. */
  code: z
    .string()
    .trim()
    .min(6)
    .max(40)
    .regex(/^[A-Za-z0-9-]+$/, 'Use letters, digits and dashes only')
    .optional(),
  label: z.string().trim().max(100).default(''),
  expiresAt: z.iso.datetime().nullable().optional(),
  maxUses: z.number().int().min(1).max(100_000).nullable().optional(),
});

export const EnrollmentCodeUpdateDTOSchema = z
  .object({
    label: z.string().trim().max(100).optional(),
    isActive: z.boolean().optional(),
    expiresAt: z.iso.datetime().nullable().optional(),
    maxUses: z.number().int().min(1).max(100_000).nullable().optional(),
  })
  .refine((input) => Object.keys(input).length > 0, {
    message: 'Provide at least one field to update',
  });

export const EnrollmentCodeListQuerySchema = z.object({
  classId: z.uuid().optional(),
});

export type VerifyEnrollmentCodeDTO = z.infer<typeof VerifyEnrollmentCodeDTOSchema>;
export type EnrollmentCodeCreateDTO = z.infer<typeof EnrollmentCodeCreateDTOSchema>;
export type EnrollmentCodeUpdateDTO = z.infer<typeof EnrollmentCodeUpdateDTOSchema>;
export type EnrollmentCodeListQueryDTO = z.infer<typeof EnrollmentCodeListQuerySchema>;
