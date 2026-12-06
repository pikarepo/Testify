import type {
  AttemptState,
  AttemptSummary,
  GradedResponse,
} from 'app-domain';
import { query, queryOne } from '../../../../lib/db';
import type { AttemptRow, ResponseRow } from './attempt-types';
import { ATTEMPT_COLUMNS, RESPONSE_COLUMNS } from './attempt-types';
import { toGradedResponse, toState, toSummary } from './attempt-mappers';

/** Read-side queries for attempts and their graded responses. */
export class AttemptQueryRepository {
  async findById(id: string): Promise<AttemptState | null> {
    const row = await queryOne<AttemptRow>(
      `select ${ATTEMPT_COLUMNS} from public.attempts where id = $1`,
      [id],
      'Could not load the attempt.',
    );
    return row ? toState(row) : null;
  }

  async findActiveByStudent(studentId: string): Promise<AttemptState | null> {
    const row = await queryOne<AttemptRow>(
      `select ${ATTEMPT_COLUMNS} from public.attempts
       where student_id = $1 and status = 'in_progress' and voided_at is null
       order by started_at desc
       limit 1`,
      [studentId],
      'Could not load the active attempt.',
    );
    return row ? toState(row) : null;
  }

  async countSubmitted(studentId: string): Promise<number> {
    const row = await queryOne<{ count: number | string }>(
      `select count(*)::int as count from public.attempts
       where student_id = $1 and status = 'submitted' and voided_at is null`,
      [studentId],
      'Could not count attempts.',
    );
    return Number(row?.count ?? 0);
  }

  async listByStudent(studentId: string): Promise<AttemptSummary[]> {
    const rows = await query<AttemptRow>(
      `select ${ATTEMPT_COLUMNS} from public.attempts
       where student_id = $1
       order by started_at desc`,
      [studentId],
      'Could not load attempts.',
    );
    return rows.map(toSummary);
  }

  async listAll(): Promise<AttemptSummary[]> {
    const rows = await query<AttemptRow>(
      `select ${ATTEMPT_COLUMNS} from public.attempts order by started_at desc`,
      [],
      'Could not load attempts.',
    );
    return rows.map(toSummary);
  }

  async findSummary(id: string): Promise<AttemptSummary | null> {
    const row = await queryOne<AttemptRow>(
      `select ${ATTEMPT_COLUMNS} from public.attempts where id = $1`,
      [id],
      'Could not load the attempt.',
    );
    return row ? toSummary(row) : null;
  }

  async findResponses(attemptId: string): Promise<GradedResponse[]> {
    const rows = await query<ResponseRow>(
      `select ${RESPONSE_COLUMNS} from public.attempt_responses
       where attempt_id = $1
       order by position asc`,
      [attemptId],
      'Could not load attempt responses.',
    );
    return rows.map(toGradedResponse);
  }

  async findResponse(attemptId: string, questionId: string): Promise<GradedResponse | null> {
    const row = await queryOne<ResponseRow>(
      `select ${RESPONSE_COLUMNS} from public.attempt_responses
       where attempt_id = $1 and question_id = $2
       order by position asc
       limit 1`,
      [attemptId, questionId],
      'Could not load attempt responses.',
    );
    return row ? toGradedResponse(row) : null;
  }
}
