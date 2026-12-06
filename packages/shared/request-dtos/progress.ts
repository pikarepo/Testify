import { z } from 'zod';

/**
 * Progress overview for a student, optionally narrowed by subjects.
 *
 * `midtermId` is accepted only by the admin per-student endpoint. It is ignored
 * for the signed-in student's `/analytics/me/progress` view: the current midterm
 * is selected server-side from the admin-marked active midterms.
 */
export const StudentProgressQuerySchema = z.object({
  midtermId: z
    .uuid()
    .optional()
    .describe('Admin-only filter for /students/:studentId/progress; ignored by /me/progress.'),
  /** Comma-separated subject ids. */
  subjectIds: z.string().max(500).optional(),
});

/**
 * Optional period filter for the signed-in student's own report. The API still
 * resolves the current period first, so a past id cannot expose old attempts.
 */
export const StudentReportQuerySchema = z.object({
  midtermId: z.uuid().optional(),
});

export type StudentReportQueryDTO = z.infer<typeof StudentReportQuerySchema>;

/** Per-midterm progress view: the midterm is mandatory here. */
export const StudentMidtermProgressQuerySchema = z.object({
  midtermId: z.uuid(),
  /** Comma-separated subject ids. */
  subjectIds: z.string().max(500).optional(),
});

export type StudentProgressQueryDTO = z.infer<typeof StudentProgressQuerySchema>;
export type StudentMidtermProgressQueryDTO = z.infer<typeof StudentMidtermProgressQuerySchema>;
