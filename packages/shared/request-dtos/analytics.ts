import { z } from 'zod';

export const StudentListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
});

export const AttemptListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  studentId: z.uuid({ message: 'Student id must be a valid UUID' }).optional(),
  status: z.enum(['in_progress', 'submitted']).optional(),
  includeVoided: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .default(false)
    .transform((value) => value === true || value === 'true'),
});

export const ExportAttemptsQuerySchema = z.object({
  studentId: z.uuid({ message: 'Student id must be a valid UUID' }).optional(),
  status: z.enum(['in_progress', 'submitted']).optional(),
  includeVoided: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .default(false)
    .transform((value) => value === true || value === 'true'),
});

export const StudentIdParamSchema = z.uuid({ message: 'Student id must be a valid UUID' });
export const AttemptIdParamSchema = z.uuid({ message: 'Attempt id must be a valid UUID' });

export type StudentListQueryDTO = z.infer<typeof StudentListQuerySchema>;
export type AttemptListQueryDTO = z.infer<typeof AttemptListQuerySchema>;
export type ExportAttemptsQueryDTO = z.infer<typeof ExportAttemptsQuerySchema>;
