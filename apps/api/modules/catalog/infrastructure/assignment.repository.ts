import type { QuizAssignment } from 'app-shared';
import { z } from 'zod';
import { getSupabaseAdmin } from '../../../lib/supabase';
import { failOnDbError } from '../../../lib/supabase-errors';

const STORAGE_KEY = 'quiz_assignments';

const StoredAssignmentSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  description: z.string(),
  classId: z.uuid(),
  midtermId: z.uuid().nullable().default(null),
  studentId: z.uuid().nullable(),
  subjectId: z.uuid(),
  chapterId: z.uuid().nullable(),
  topicIds: z.array(z.uuid()),
  questionCount: z.number().int().min(1).max(100),
  dueAt: z.string().nullable(),
  isActive: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
  createdBy: z.string().nullable(),
});

const StoredValueSchema = z.array(StoredAssignmentSchema);

/**
 * Assignments live in app_settings so they work with the live schema without a
 * second migration. The table is service-role only, matching the catalog.
 */
export class AssignmentRepository {
  async list(): Promise<QuizAssignment[]> {
    const { data, error } = await getSupabaseAdmin()
      .from('app_settings')
      .select('value')
      .eq('key', STORAGE_KEY)
      .maybeSingle<{ value: unknown }>();
    failOnDbError(error, 'Could not load quiz assignments.');

    const parsed = StoredValueSchema.safeParse(data?.value ?? []);
    if (!parsed.success) {
      console.warn('[catalog] ignoring malformed quiz assignments:', parsed.error.message);
      return [];
    }
    return parsed.data;
  }

  async save(assignments: QuizAssignment[]): Promise<void> {
    const parsed = StoredValueSchema.parse(assignments);
    const { error } = await getSupabaseAdmin().from('app_settings').upsert(
      {
        key: STORAGE_KEY,
        value: parsed,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'key' },
    );
    failOnDbError(error, 'Could not save quiz assignments.');
  }
}
