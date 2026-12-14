import type { AttemptState, AttemptSummary, GradedResponse } from 'app-domain';
import type { Id } from 'app-shared';
import { query, queryOne } from '../../../../lib/db';
import { toGradedResponse, toState, toSummary } from './attempt-mappers';
import type { AttemptRow, ResponseRow } from './attempt-types';
import { ATTEMPT_COLUMNS, RESPONSE_COLUMNS } from './attempt-types';

interface AttemptFilters {
  where: string;
  params: unknown[];
}

/** Fixed SQL fragments for the ledger filters; every value stays a parameter. */
function attemptFilters(query: {
  studentId?: Id;
  status?: AttemptSummary['status'];
  includeVoided: boolean;
}): AttemptFilters {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (query.studentId) {
    params.push(query.studentId);
    clauses.push(`student_id = $${params.length}`);
  }
  if (query.status) {
    params.push(query.status);
    clauses.push(`status = $${params.length}`);
  }
  if (!query.includeVoided) clauses.push('voided_at is null');
  const where = clauses.length > 0 ? `where ${clauses.join(' and ')}` : '';
  return { where, params };
}

/** Read-side queries for attempts and their graded responses. */
export class AttemptQueryRepository {
  async findById(id: Id): Promise<AttemptState | null> {
    const row = await queryOne<AttemptRow>(
      `select ${ATTEMPT_COLUMNS} from public.attempts where id = $1`,
      [id],
      'Could not load the attempt.',
    );
    return row ? toState(row) : null;
  }

  async findActiveByStudent(studentId: Id): Promise<AttemptState | null> {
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

  async countSubmitted(studentId: Id): Promise<number> {
    const row = await queryOne<{ count: number | string }>(
      `select count(*)::int as count from public.attempts
       where student_id = $1 and status = 'submitted' and voided_at is null`,
      [studentId],
      'Could not count attempts.',
    );
    return Number(row?.count ?? 0);
  }

  async listByStudent(studentId: Id): Promise<AttemptSummary[]> {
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

  /**
   * One SQL page for the admin ledger. `count(*) over()` carries the total, so
   * a page needs one round trip instead of a count query plus a data query.
   */
  async listPage(page: {
    studentId?: Id;
    status?: AttemptSummary['status'];
    includeVoided: boolean;
    limit: number;
    offset: number;
  }): Promise<{ items: AttemptSummary[]; total: number }> {
    const filters = attemptFilters(page);
    const params = [...filters.params, page.limit, page.offset];
    const rows = await query<AttemptRow & { __total?: string | number }>(
      `select ${ATTEMPT_COLUMNS}, count(*) over() as __total
         from public.attempts
        ${filters.where}
        order by started_at desc, id desc
        limit $${params.length - 1} offset $${params.length}`,
      params,
      'Could not load attempts.',
    );
    if (rows.length === 0) {
      // An empty page (for example offset past the end) still reports the total.
      const total = await this.countMatching(filters);
      return { items: [], total };
    }
    return { items: rows.map(toSummary), total: Number(rows[0]?.__total ?? rows.length) };
  }

  private async countMatching(filters: AttemptFilters): Promise<number> {
    const row = await queryOne<{ count: number | string }>(
      `select count(*)::int as count from public.attempts ${filters.where}`,
      filters.params,
      'Could not count attempts.',
    );
    return Number(row?.count ?? 0);
  }

  async findSummary(id: Id): Promise<AttemptSummary | null> {
    const row = await queryOne<AttemptRow>(
      `select ${ATTEMPT_COLUMNS} from public.attempts where id = $1`,
      [id],
      'Could not load the attempt.',
    );
    return row ? toSummary(row) : null;
  }

  async findResponses(attemptId: Id): Promise<GradedResponse[]> {
    const rows = await query<ResponseRow>(
      `select ${RESPONSE_COLUMNS} from public.attempt_responses
       where attempt_id = $1
       order by position asc`,
      [attemptId],
      'Could not load attempt responses.',
    );
    return rows.map(toGradedResponse);
  }

  async findResponse(attemptId: Id, questionId: Id): Promise<GradedResponse | null> {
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
