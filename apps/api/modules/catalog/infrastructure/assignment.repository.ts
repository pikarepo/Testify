import type { QuizAssignment } from 'app-shared';
import { fetchAllPages } from '../../../lib/pagination';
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
  /** PostgREST silently caps a single response at 1000 rows, so page the full set. */
  async list(): Promise<QuizAssignment[]> {
    const rows = await fetchAllPages<AssignmentRow>(async (offset, limit) => {
      const { data, error } = await getSupabaseAdmin()
        .from('quiz_assignments')
        .select(COLUMNS)
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .range(offset, offset + limit - 1)
        .returns<AssignmentRow[]>();
      failOnDbError(error, 'Could not load quiz assignments.');
      return data ?? [];
    });
    return rows.map(toAssignment);
  }

  async findById(id: string): Promise<QuizAssignment | null> {
    const { data, error } = await getSupabaseAdmin()
      .from('quiz_assignments')
      .select(COLUMNS)
      .eq('id', id)
      .maybeSingle<AssignmentRow>();
    failOnDbError(error, 'Could not load the quiz assignment.');
    return data ? toAssignment(data) : null;
  }

  /** Direct lookup so scope checks are never affected by list truncation. */
  async hasMidtermReference(midtermId: string, activeOnly = false): Promise<boolean> {
    let query = getSupabaseAdmin()
      .from('quiz_assignments')
      .select('id')
      .eq('midterm_id', midtermId);
    if (activeOnly) query = query.eq('is_active', true);
    const { data, error } = await query.limit(1).returns<Array<{ id: string }>>();
    failOnDbError(error, 'Could not check quiz assignments for this midterm.');
    return (data?.length ?? 0) > 0;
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

    const topicRows = assignments.flatMap((assignment) =>
      [...new Set(assignment.topicIds)].map((topicId) => ({
        assignment_id: assignment.id,
        topic_id: topicId,
      })),
    );
    if (topicRows.length > 0) {
      // Write the new scopes before pruning. A failed upsert must not leave
      // assignments without any topic rows at all.
      const { error: topicError } = await db.from('quiz_assignment_topics').upsert(topicRows);
      failOnDbError(topicError, 'Could not save quiz assignment topics.');
    }

    // Prune only rows that belong to the assignments being synchronised and
    // that are no longer in those assignments' desired topic sets. Grouping by
    // topic set keeps the number of round trips small for large assignment sets.
    const groups = new Map<string, { ids: string[]; topics: string[] }>();
    for (const assignment of assignments) {
      const topics = [...new Set(assignment.topicIds)].sort((a, b) => a.localeCompare(b));
      const key = topics.join(',');
      const group = groups.get(key) ?? { ids: [], topics };
      group.ids.push(assignment.id);
      groups.set(key, group);
    }
    for (const group of groups.values()) {
      for (let i = 0; i < group.ids.length; i += 100) {
        let query = db
          .from('quiz_assignment_topics')
          .delete()
          .in('assignment_id', group.ids.slice(i, i + 100));
        // PostgREST expects the `in` value list as a parenthesised string.
        if (group.topics.length > 0) {
          query = query.not('topic_id', 'in', `(${group.topics.join(',')})`);
        }
        const { error: pruneTopicsError } = await query;
        failOnDbError(pruneTopicsError, 'Could not prune quiz assignment topics.');
      }
    }

    // Delete only IDs that are actually obsolete. A `.not('id','in',...)`
    // filter with thousands of UUIDs would exceed PostgREST's URL limits.
    const keep = new Set(assignments.map((assignment) => assignment.id));
    const currentIds = await fetchAllPages<{ id: string }>(async (offset, limit) => {
      const { data, error } = await db
        .from('quiz_assignments')
        .select('id')
        .order('id', { ascending: true })
        .range(offset, offset + limit - 1)
        .returns<Array<{ id: string }>>();
      failOnDbError(error, 'Could not inspect quiz assignments before pruning.');
      return data ?? [];
    });
    const obsolete = currentIds.map((row) => row.id).filter((id) => !keep.has(id));
    for (let i = 0; i < obsolete.length; i += 100) {
      const { error: pruneError } = await db
        .from('quiz_assignments')
        .delete()
        .in('id', obsolete.slice(i, i + 100));
      failOnDbError(pruneError, 'Could not prune quiz assignments.');
    }
  }
}
