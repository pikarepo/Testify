import type { QuizAssignment } from 'app-shared';
import { getSupabaseAdmin } from '../../../lib/supabase';
import { failOnDbError } from '../../../lib/supabase-errors';

interface AssignmentRow {
  id: string;
  title: string;
  description: string;
  class_id: string;
  midterm_id: string | null;
  student_id: string | null;
  subject_id: string;
  chapter_id: string | null;
  question_count: number;
  due_at: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  created_by: string | null;
  quiz_assignment_topics?: Array<{ topic_id: string }>;
}

const COLUMNS = [
  'id',
  'title',
  'description',
  'class_id',
  'midterm_id',
  'student_id',
  'subject_id',
  'chapter_id',
  'question_count',
  'due_at',
  'is_active',
  'created_at',
  'updated_at',
  'created_by',
  'quiz_assignment_topics(topic_id)',
].join(', ');

function toAssignment(row: AssignmentRow): QuizAssignment {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    classId: row.class_id,
    midtermId: row.midterm_id,
    studentId: row.student_id,
    subjectId: row.subject_id,
    chapterId: row.chapter_id,
    topicIds: (row.quiz_assignment_topics ?? []).map((item) => item.topic_id),
    questionCount: row.question_count,
    dueAt: row.due_at,
    isActive: row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    createdBy: row.created_by,
  };
}

function toRow(assignment: QuizAssignment): Record<string, unknown> {
  return {
    id: assignment.id,
    title: assignment.title,
    description: assignment.description,
    class_id: assignment.classId,
    midterm_id: assignment.midtermId,
    student_id: assignment.studentId,
    subject_id: assignment.subjectId,
    chapter_id: assignment.chapterId,
    question_count: assignment.questionCount,
    due_at: assignment.dueAt,
    is_active: assignment.isActive,
    created_at: assignment.createdAt,
    updated_at: assignment.updatedAt,
    created_by: assignment.createdBy,
  };
}

/** Admin-created quizzes are first-class rows with relational topic scope. */
export class AssignmentRepository {
  async list(): Promise<QuizAssignment[]> {
    const { data, error } = await getSupabaseAdmin()
      .from('quiz_assignments')
      .select(COLUMNS)
      .order('created_at', { ascending: true })
      .returns<AssignmentRow[]>();
    failOnDbError(error, 'Could not load quiz assignments.');
    return (data ?? []).map(toAssignment);
  }

  /** Synchronises the full assignment set with the rows supplied by the app service. */
  async save(assignments: QuizAssignment[]): Promise<void> {
    const db = getSupabaseAdmin();
    if (assignments.length === 0) {
      const { error } = await db.from('quiz_assignments').delete().not('id', 'is', 'null');
      failOnDbError(error, 'Could not clear quiz assignments.');
      return;
    }

    const { error: upsertError } = await db
      .from('quiz_assignments')
      .upsert(assignments.map(toRow), { onConflict: 'id' });
    failOnDbError(upsertError, 'Could not save quiz assignments.');

    const ids = assignments.map((assignment) => assignment.id);
    const { error: clearTopicsError } = await db
      .from('quiz_assignment_topics')
      .delete()
      .in('assignment_id', ids);
    failOnDbError(clearTopicsError, 'Could not clear quiz assignment topics.');

    const topicRows = assignments.flatMap((assignment) =>
      [...new Set(assignment.topicIds)].map((topicId) => ({
        assignment_id: assignment.id,
        topic_id: topicId,
      })),
    );
    if (topicRows.length > 0) {
      const { error: topicError } = await db.from('quiz_assignment_topics').upsert(topicRows);
      failOnDbError(topicError, 'Could not save quiz assignment topics.');
    }

    // PostgREST expects the `in` value list as a parenthesised string.
    const { error: pruneError } = await db
      .from('quiz_assignments')
      .delete()
      .not('id', 'in', `(${ids.join(',')})`);
    failOnDbError(pruneError, 'Could not prune quiz assignments.');
  }
}
