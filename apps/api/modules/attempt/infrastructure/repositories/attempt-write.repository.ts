import type { AttemptGrade, AttemptState, AttemptSummary } from 'app-domain';
import { BadRequestError, ConflictError } from 'app-domain';
import type { Id } from 'app-shared';
import { execute, queryOne } from '../../../../lib/db';
import type { AttemptSubmission } from '../../application/ports/AttemptSubmission';
import { serializeDraftAnswers, toAttemptResponseRows, toSummary } from './attempt-mappers';
import type {
  AttemptRow,
  MarkVoidedInput,
  SaveProgressInput,
  StoredAttemptState,
} from './attempt-types';
import { ATTEMPT_COLUMNS } from './attempt-types';

function databaseCode(error: unknown): string | undefined {
  const candidate = error as { databaseCode?: string; code?: string; cause?: { code?: string } };
  return candidate.databaseCode ?? candidate.code ?? candidate.cause?.code;
}

function databaseMessage(error: unknown): string {
  const candidate = error as { message?: string; cause?: { message?: string } };
  return candidate.cause?.message ?? candidate.message ?? '';
}

/** Write-side operations, including the submission function call. */
export class AttemptWriteRepository implements AttemptSubmission {
  async create(state: AttemptState): Promise<void> {
    const meta = state as StoredAttemptState;
    try {
      await execute(
        `insert into public.attempts (
           id, student_id, status, questions, question_count, started_at,
           expires_at, draft_answers, subject_id, chapter_id, midterm_id,
           assignment_id, pending_review_count, current_index
         ) values ($1, $2, $3, $4::jsonb, $5, $6, $7, $8::jsonb, $9, $10, $11, $12, 0, $13)`,
        [
          state.id,
          state.studentId,
          state.status,
          JSON.stringify(state.questions),
          state.questions.length,
          state.startedAt.toISOString(),
          state.expiresAt?.toISOString() ?? null,
          JSON.stringify(state.draftAnswers),
          meta.subjectId ?? null,
          meta.chapterId ?? null,
          meta.midtermId ?? null,
          meta.assignmentId ?? null,
          state.currentIndex ?? 0,
        ],
        'Could not create the attempt.',
      );
    } catch (error) {
      if (databaseCode(error) === '23505') {
        throw new ConflictError(
          'You already have an attempt in progress. Resume it before starting another.',
        );
      }
      throw error;
    }
  }

  async delete(attemptId: Id): Promise<boolean> {
    const row = await queryOne<{ id: Id }>(
      `delete from public.attempts where id = $1 returning id`,
      [attemptId],
      'Could not delete the attempt.',
    );
    return Boolean(row);
  }

  async saveProgress(input: SaveProgressInput): Promise<void> {
    if (input.expectedSavedAt && !Number.isFinite(input.expectedSavedAt.getTime())) {
      throw new BadRequestError('savedAt must be a valid ISO timestamp.');
    }
    const expectedDraft =
      input.expectedAnswers === undefined ? null : serializeDraftAnswers(input.expectedAnswers);
    const row = await queryOne<{ id: Id }>(
      `update public.attempts
       set draft_answers = $3::jsonb, updated_at = $4,
           current_index = coalesce($7::int, current_index)
       where id = $1
         and student_id = $2
         and status = 'in_progress'
         and voided_at is null
         and ($5::jsonb is null or draft_answers = $5::jsonb)
         and ($6::timestamptz is null or updated_at = $6)
       returning id`,
      [
        input.attemptId,
        input.studentId,
        serializeDraftAnswers(input.answers),
        input.savedAt.toISOString(),
        expectedDraft,
        input.expectedSavedAt?.toISOString() ?? null,
        input.currentIndex ?? null,
      ],
      'Could not save your progress.',
    );
    if (!row) {
      throw new ConflictError('Your draft has changed. Reload the attempt before saving again.');
    }
  }

  async extend(input: {
    attemptId: Id;
    expiresAt: Date;
    extendedSeconds: number;
  }): Promise<AttemptSummary | null> {
    const row = await queryOne<AttemptRow>(
      `update public.attempts
       set expires_at = $2, extended_seconds = $3
       where id = $1 and status = 'in_progress' and voided_at is null
       returning ${ATTEMPT_COLUMNS}`,
      [input.attemptId, input.expiresAt.toISOString(), input.extendedSeconds],
      'Could not extend the attempt.',
    );
    return row ? toSummary(row) : null;
  }

  async markVoided(input: MarkVoidedInput): Promise<AttemptSummary | null> {
    const statusGuard = input.onlyInProgress ? "and status = 'in_progress'" : '';
    const row = await queryOne<AttemptRow>(
      `update public.attempts
       set voided_at = $2, void_reason = $3
       where id = $1 and voided_at is null ${statusGuard}
       returning ${ATTEMPT_COLUMNS}`,
      [input.attemptId, input.voidedAt.toISOString(), input.reason],
      'Could not void the attempt.',
    );
    return row ? toSummary(row) : null;
  }

  async saveSubmission(input: {
    attemptId: Id;
    studentId: Id;
    grade: AttemptGrade;
    submittedAt: Date;
    subjectId?: Id | null;
    midtermId?: Id | null;
  }): Promise<void> {
    await this.submit(input);
  }

  async submit(input: Parameters<AttemptSubmission['submit']>[0]): Promise<void> {
    try {
      await queryOne(
        `select public.submit_attempt(
           $1::uuid, $2::uuid, $3::timestamptz, $4, $5, $6, $7, $8, $9,
           $10::jsonb, $11
         )`,
        [
          input.attemptId,
          input.studentId,
          input.submittedAt.toISOString(),
          input.grade.correctCount,
          input.grade.wrongCount,
          input.grade.unansweredCount,
          input.grade.score,
          input.grade.percentage,
          input.grade.durationSeconds,
          JSON.stringify(
            toAttemptResponseRows(input.grade.responses, {
              subjectId: input.subjectId,
              midtermId: input.midtermId,
            }),
          ),
          input.grade.pendingReviewCount ?? 0,
        ],
        'Could not save the attempt result.',
      );
    } catch (error) {
      if (databaseMessage(error).includes('ATTEMPT_NOT_SUBMITTABLE')) {
        throw new ConflictError('This attempt has already been submitted.');
      }
      throw error;
    }
  }
}
