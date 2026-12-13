import type { AttemptSummary, GradedResponse } from 'app-domain';
import type { Id } from 'app-shared';
import { query, queryOne } from '../../../../lib/db';
import { toGradedResponse, toSummary } from './attempt-mappers';
import type { AttemptRow, ResponseRow } from './attempt-types';
import { ATTEMPT_COLUMNS, RESPONSE_COLUMNS } from './attempt-types';

/** Instructor review of written answers on a submitted attempt. */
export class AttemptReviewRepository {
  async updateResponseReview(input: {
    attemptId: Id;
    questionId: Id;
    awardedMarks: number;
    feedback: string | null;
  }): Promise<GradedResponse | null> {
    const attempt = await queryOne<{
      student_id: string;
      status: string;
      voided_at: Date | string | null;
    }>(
      `select student_id, status, voided_at from public.attempts where id = $1`,
      [input.attemptId],
      'Could not load the attempt.',
    );
    if (!attempt || attempt.status !== 'submitted' || attempt.voided_at) return null;

    const updated = await queryOne<{ question_id: string }>(
      `update public.attempt_responses
       set grading_status = 'graded', awarded_marks = $4, feedback = $5,
           is_correct = $4 >= 50
       where attempt_id = $1 and student_id = $2 and question_id = $3
         and grading_status = 'pending_review'
       returning question_id`,
      [input.attemptId, attempt.student_id, input.questionId, input.awardedMarks, input.feedback],
      'Could not save the review.',
    );
    if (!updated) return null;

    const row = await queryOne<ResponseRow>(
      `select ${RESPONSE_COLUMNS} from public.attempt_responses
       where attempt_id = $1 and question_id = $2
       order by position asc limit 1`,
      [input.attemptId, input.questionId],
      'Could not load attempt responses.',
    );
    return row ? toGradedResponse(row) : null;
  }

  async updateReviewSummary(input: {
    attemptId: Id;
    correctCount: number;
    wrongCount: number;
    unansweredCount: number;
    score: number;
    percentage: number;
    pendingReviewCount: number;
  }): Promise<AttemptSummary | null> {
    const row = await queryOne<AttemptRow>(
      `update public.attempts
       set correct_count = $2, wrong_count = $3, unanswered_count = $4,
           score = $5, percentage = $6, pending_review_count = $7
       where id = $1 and status = 'submitted' and voided_at is null
       returning ${ATTEMPT_COLUMNS}`,
      [
        input.attemptId,
        input.correctCount,
        input.wrongCount,
        input.unansweredCount,
        input.score,
        input.percentage,
        input.pendingReviewCount,
      ],
      'Could not save the review summary.',
    );
    return row ? toSummary(row) : null;
  }
}
