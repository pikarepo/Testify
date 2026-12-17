import type { Id, QuizAssignment } from 'app-shared';
import { query, queryOne, transaction } from '../../../lib/db';
import {
  type AssignmentRow,
  pruneStudents,
  pruneTopics,
  SELECT_ASSIGNMENT,
  toAssignment,
  toRow,
  UPSERT_ASSIGNMENTS,
} from './assignment-shared';

/** Admin-created quizzes are first-class rows with relational topic scope. */
export class AssignmentRepository {
  async list(): Promise<QuizAssignment[]> {
    const rows = await query<AssignmentRow>(
      `${SELECT_ASSIGNMENT} order by a.created_at asc, a.id asc`,
      [],
      'Could not load quiz assignments.',
    );
    return rows.map(toAssignment);
  }

  async findById(id: Id): Promise<QuizAssignment | null> {
    const row = await queryOne<AssignmentRow>(
      `${SELECT_ASSIGNMENT} where a.id = $1`,
      [id],
      'Could not load the quiz assignment.',
    );
    return row ? toAssignment(row) : null;
  }

  /** Direct lookup so scope checks are never affected by list truncation. */
  async hasMidtermReference(midtermId: Id, activeOnly = false): Promise<boolean> {
    const row = await queryOne<{ id: Id }>(
      `select id from public.quiz_assignments
       where midterm_id = $1 ${activeOnly ? 'and is_active = true' : ''}
       limit 1`,
      [midtermId],
      'Could not check quiz assignments for this midterm.',
    );
    return Boolean(row);
  }

  /** Stored files that belong to this assignment's submissions and pages. */
  async collectSubmissionPaths(assignmentId: Id): Promise<string[]> {
    const rows = await query<{ storage_path: string }>(
      `select s.file_path as storage_path
         from public.assignment_submissions s
        where s.assignment_id = $1 and s.file_path is not null
       union all
       select p.storage_path
         from public.assignment_submission_pages p
         join public.assignment_submissions s on s.id = p.submission_id
        where s.assignment_id = $1`,
      [assignmentId],
      'Could not load assignment submission files.',
    );
    return rows.map((row) => row.storage_path);
  }

  /** Synchronises the full assignment set with the rows supplied by the app service. */
  async save(assignments: QuizAssignment[]): Promise<void> {
    await transaction(async (client) => {
      if (assignments.length === 0) {
        await client.query('delete from public.quiz_assignments');
        return;
      }

      const rows = assignments.map(toRow);
      await client.query(UPSERT_ASSIGNMENTS, [JSON.stringify(rows)]);

      const topicRows = assignments.flatMap((assignment) =>
        [...new Set(assignment.topicIds)].map((topicId) => ({
          assignment_id: assignment.id,
          topic_id: topicId,
        })),
      );
      if (topicRows.length > 0) {
        await client.query(
          `insert into public.quiz_assignment_topics (assignment_id, topic_id)
           select assignment_id, topic_id
           from jsonb_to_recordset($1::jsonb) as x(assignment_id uuid, topic_id uuid)
           on conflict do nothing`,
          [JSON.stringify(topicRows)],
        );
      }

      const studentRows = assignments.flatMap((assignment) =>
        [...new Set(assignment.studentIds ?? [])].map((studentId) => ({
          assignment_id: assignment.id,
          student_id: studentId,
        })),
      );
      if (studentRows.length > 0) {
        await client.query(
          `insert into public.quiz_assignment_students (assignment_id, student_id)
           select assignment_id, student_id
           from jsonb_to_recordset($1::jsonb) as x(assignment_id uuid, student_id uuid)
           on conflict do nothing`,
          [JSON.stringify(studentRows)],
        );
      }

      // Prune only rows that are no longer in their assignment's desired set.
      await pruneTopics(client, rows);
      await pruneStudents(
        client,
        assignments.map((assignment) => assignment.id),
        studentRows,
      );

      const keep = assignments.map((assignment) => assignment.id);
      await client.query('delete from public.quiz_assignments where not (id = any($1::uuid[]))', [
        keep,
      ]);
    }, 'Could not save quiz assignments.');
  }
}
