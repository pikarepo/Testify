import type { JobKind } from 'agent-protocol';
import { ConflictError } from '../../../errors/app-error';
import { query, queryOne, transaction } from '../../../lib/db';
import {
  ACTIVE_JOB_STATUSES,
  type GenerationJobRecord,
  type JobStatus,
  type JobVisibility,
} from '../application/types';

interface JobRow {
  job_id: string;
  requested_by_user_id: string;
  requester_role: 'admin' | 'student';
  token_id: string | null;
  kind: JobKind;
  visibility: JobVisibility;
  status: JobStatus;
  subject: string;
  chapter_id: string | null;
  structure: unknown | null;
  instruction: string;
  source_text: string | null;
  provider: string | null;
  model: string | null;
  agent_id: string | null;
  attempts: number;
  max_attempts: number;
  idempotency_key: string | null;
  payload_sha256: string | null;
  question_count: number | null;
  verification_issues: string[] | null;
  import_result: unknown | null;
  result_payload: unknown | null;
  approved_by_user_id: string | null;
  approved_at: Date | string | null;
  error_message: string | null;
  created_at: Date | string;
  updated_at: Date | string;
  completed_at: Date | string | null;
}

const COLUMNS = `job_id, requested_by_user_id, requester_role, token_id, kind, visibility, status,
  subject, chapter_id, structure, instruction, source_text, provider, model, agent_id, attempts,
  max_attempts, idempotency_key, payload_sha256, question_count, verification_issues,
  import_result, result_payload, approved_by_user_id, approved_at, error_message, created_at,
  updated_at, completed_at`;

const iso = (value: Date | string | null): string | null =>
  value === null ? null : new Date(value).toISOString();

function toRecord(row: JobRow): GenerationJobRecord {
  return {
    jobId: row.job_id,
    requestedByUserId: row.requested_by_user_id,
    requesterRole: row.requester_role,
    tokenId: row.token_id,
    kind: row.kind,
    visibility: row.visibility,
    status: row.status,
    subject: row.subject,
    chapterId: row.chapter_id,
    structure: row.structure,
    instruction: row.instruction,
    sourceText: row.source_text,
    provider: row.provider,
    model: row.model,
    agentId: row.agent_id,
    attempts: row.attempts,
    maxAttempts: row.max_attempts,
    idempotencyKey: row.idempotency_key,
    payloadSha256: row.payload_sha256,
    questionCount: row.question_count,
    verificationIssues: row.verification_issues ?? [],
    importResult: row.import_result,
    resultPayload: row.result_payload,
    approvedByUserId: row.approved_by_user_id,
    approvedAt: iso(row.approved_at),
    errorMessage: row.error_message,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
    completedAt: iso(row.completed_at),
  };
}

export interface CreateGenerationJobInput {
  jobId: string;
  requestedByUserId: string;
  requesterRole: 'admin' | 'student';
  tokenId: string | null;
  kind: JobKind;
  visibility: JobVisibility;
  subject: string;
  chapterId: string | null;
  structure: unknown | null;
  instruction: string;
  sourceText: string | null;
  provider: string | null;
  model: string | null;
  maxAttempts: number;
  idempotencyKey: string | null;
}

export interface CreateLimits {
  dailyJobQuota: number;
  maxConcurrentJobs: number;
}

export type JobPatch = Partial<{
  status: JobStatus;
  agentId: string | null;
  attempts: number;
  payloadSha256: string | null;
  questionCount: number | null;
  verificationIssues: string[];
  importResult: unknown | null;
  resultPayload: unknown | null;
  approvedByUserId: string | null;
  approvedAt: string | null;
  errorMessage: string | null;
  completedAt: string | null;
}>;

const PATCH_COLUMNS: Record<keyof JobPatch, string> = {
  status: 'status',
  agentId: 'agent_id',
  attempts: 'attempts',
  payloadSha256: 'payload_sha256',
  questionCount: 'question_count',
  verificationIssues: 'verification_issues',
  importResult: 'import_result',
  resultPayload: 'result_payload',
  approvedByUserId: 'approved_by_user_id',
  approvedAt: 'approved_at',
  errorMessage: 'error_message',
  completedAt: 'completed_at',
};

export class GenerationJobRepository {
  /**
   * Quota, concurrency and the job row are committed together: a concurrent
   * request cannot slip past a limit, and a failed insert does not burn quota.
   */
  async create(
    input: CreateGenerationJobInput,
    limits: CreateLimits,
  ): Promise<GenerationJobRecord> {
    return transaction(async (client) => {
      await client.query(
        `insert into public.agent_token_usage (user_id, day, jobs_requested)
         values ($1, current_date, 0)
         on conflict (user_id, day) do nothing`,
        [input.requestedByUserId],
      );

      const usage = await client.query<{ jobs_requested: number }>(
        `select jobs_requested from public.agent_token_usage
         where user_id = $1 and day = current_date
         for update`,
        [input.requestedByUserId],
      );
      const used = usage.rows[0]?.jobs_requested ?? 0;
      if (used >= limits.dailyJobQuota) {
        throw new ConflictError(
          `Daily generation quota reached (${limits.dailyJobQuota} jobs). Try again tomorrow.`,
        );
      }

      const active = await client.query<{ count: string }>(
        `select count(*)::text as count from public.agent_generation_jobs
         where requested_by_user_id = $1 and status = any($2::text[])`,
        [input.requestedByUserId, ACTIVE_JOB_STATUSES],
      );
      if (Number(active.rows[0]?.count ?? 0) >= limits.maxConcurrentJobs) {
        throw new ConflictError(
          `You already have ${limits.maxConcurrentJobs} job(s) running. Wait for one to finish.`,
        );
      }

      await client.query(
        `update public.agent_token_usage
         set jobs_requested = jobs_requested + 1
         where user_id = $1 and day = current_date`,
        [input.requestedByUserId],
      );

      const inserted = await client.query<JobRow>(
        `insert into public.agent_generation_jobs (
           job_id, requested_by_user_id, requester_role, token_id, kind, visibility, status,
           subject, chapter_id, structure, instruction, source_text, provider, model,
           max_attempts, idempotency_key
         ) values ($1,$2,$3,$4,$5,$6,'queued',$7,$8,$9,$10,$11,$12,$13,$14,$15)
         returning ${COLUMNS}`,
        [
          input.jobId,
          input.requestedByUserId,
          input.requesterRole,
          input.tokenId,
          input.kind,
          input.visibility,
          input.subject,
          input.chapterId,
          input.structure === null ? null : JSON.stringify(input.structure),
          input.instruction,
          input.sourceText,
          input.provider,
          input.model,
          input.maxAttempts,
          input.idempotencyKey,
        ],
      );
      const row = inserted.rows[0];
      if (!row) throw new Error('Job was not created.');
      return toRecord(row);
    }, 'Could not create the generation job.');
  }

  async findById(jobId: string): Promise<GenerationJobRecord | null> {
    const row = await queryOne<JobRow>(
      `select ${COLUMNS} from public.agent_generation_jobs where job_id = $1`,
      [jobId],
      'Could not load the generation job.',
    );
    return row ? toRecord(row) : null;
  }

  async findByIdempotencyKey(userId: string, key: string): Promise<GenerationJobRecord | null> {
    const row = await queryOne<JobRow>(
      `select ${COLUMNS} from public.agent_generation_jobs
       where requested_by_user_id = $1 and idempotency_key = $2`,
      [userId, key],
      'Could not load the generation job.',
    );
    return row ? toRecord(row) : null;
  }

  async list(input: {
    requesterId?: string;
    status?: string;
    limit: number;
    offset: number;
  }): Promise<{ rows: GenerationJobRecord[]; total: number }> {
    const clauses: string[] = [];
    const values: unknown[] = [];
    if (input.requesterId) {
      values.push(input.requesterId);
      clauses.push(`requested_by_user_id = $${values.length}`);
    }
    if (input.status) {
      values.push(input.status);
      clauses.push(`status = $${values.length}`);
    }
    const where = clauses.length > 0 ? `where ${clauses.join(' and ')}` : '';

    const rows = await query<JobRow>(
      `select ${COLUMNS} from public.agent_generation_jobs
       ${where} order by created_at desc limit $${values.length + 1} offset $${values.length + 2}`,
      [...values, input.limit, input.offset],
      'Could not list generation jobs.',
    );
    const total = await queryOne<{ count: string }>(
      `select count(*)::text as count from public.agent_generation_jobs ${where}`,
      values,
      'Could not count generation jobs.',
    );
    return { rows: rows.map(toRecord), total: Number(total?.count ?? 0) };
  }

  async update(jobId: string, patch: JobPatch): Promise<GenerationJobRecord | null> {
    const entries = Object.entries(patch).filter(([, value]) => value !== undefined) as [
      keyof JobPatch,
      unknown,
    ][];
    if (entries.length === 0) return this.findById(jobId);

    const values: unknown[] = [jobId];
    const assignments = entries.map(([field, value]) => {
      values.push(
        field === 'verificationIssues' || field === 'importResult' || field === 'resultPayload'
          ? JSON.stringify(value)
          : value,
      );
      return `${PATCH_COLUMNS[field]} = $${values.length}`;
    });

    const row = await queryOne<JobRow>(
      `update public.agent_generation_jobs
       set ${assignments.join(', ')}, updated_at = now()
       where job_id = $1
       returning ${COLUMNS}`,
      values,
      'Could not update the generation job.',
    );
    return row ? toRecord(row) : null;
  }

  /** Add generated questions to the daily usage counter after an accepted import. */
  async addQuestionsGenerated(userId: string, count: number): Promise<void> {
    if (count <= 0) return;
    await query(
      `insert into public.agent_token_usage (user_id, day, questions_generated)
       values ($1, current_date, $2)
       on conflict (user_id, day) do update
         set questions_generated = public.agent_token_usage.questions_generated + excluded.questions_generated`,
      [userId, count],
      'Could not record generated questions.',
    );
  }

  /** Stuck jobs are expired by the periodic sweep, never silently forgotten. */
  async expireStale(timeoutMs: number): Promise<number> {
    const rows = await query<{ job_id: string }>(
      `update public.agent_generation_jobs
       set status = 'expired', updated_at = now(), completed_at = now(),
           error_message = 'Job timed out waiting for the agent.'
       where status = any($1::text[])
         and updated_at < now() - ($2::text || ' milliseconds')::interval
       returning job_id`,
      [['queued', 'assigned', 'running', 'building', 'verifying', 'importing'], String(timeoutMs)],
      'Could not expire stale generation jobs.',
    );
    return rows.length;
  }

  async countActive(): Promise<number> {
    const row = await queryOne<{ count: string }>(
      `select count(*)::text as count from public.agent_generation_jobs
       where status = any($1::text[])`,
      [ACTIVE_JOB_STATUSES],
      'Could not count active generation jobs.',
    );
    return Number(row?.count ?? 0);
  }
}
