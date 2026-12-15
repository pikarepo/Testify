import type { AttemptSummary, GradedResponse, SubmittedAnswer } from 'app-domain';
import { BadRequestError, normalizeQuestionKind } from 'app-domain';
import type { AttemptRow, ResponseContext, ResponseRow, StoredAttemptState } from './attempt-types';

function iso(value: Date | string | null): string | null {
  return value === null ? null : new Date(value).toISOString();
}

/** Timestamps the schema requires, so callers get a string back. */
function isoRequired(value: Date | string): string {
  return new Date(value).toISOString();
}

export function serializeDraftAnswers(answers: SubmittedAnswer[]): string {
  if (!Array.isArray(answers)) {
    throw new BadRequestError('Draft answers must be a list.');
  }
  try {
    return JSON.stringify(answers, (_key, value) => {
      if (typeof value === 'bigint') {
        throw new BadRequestError('Draft answers contain an unsupported number.');
      }
      return value;
    });
  } catch (cause) {
    if (cause instanceof BadRequestError) throw cause;
    throw new BadRequestError('Draft answers could not be serialised.');
  }
}

export function toAttemptResponseRows(responses: GradedResponse[], context: ResponseContext = {}) {
  return responses.map((response) => ({
    question_id: response.questionId,
    category_id: response.categoryId,
    concept: response.concept,
    difficulty: response.difficulty,
    prompt: response.prompt,
    options: response.options,
    selected_option: response.selectedOption,
    correct_option: response.correctOption,
    is_correct: response.isCorrect,
    time_spent_seconds: response.timeSpentSeconds,
    position: response.position,
    question_kind: response.questionKind ?? 'mcq',
    answer_text: response.answerText ?? null,
    grading_status: response.gradingStatus ?? 'graded',
    awarded_marks: response.awardedMarks ?? 0,
    feedback: response.feedback ?? null,
    expected_answer: response.expectedAnswer ?? null,
    subject_id: context.subjectId ?? null,
    midterm_id: context.midtermId ?? null,
  }));
}

export function toSummary(row: AttemptRow): AttemptSummary {
  return {
    id: row.id,
    studentId: row.student_id,
    status: row.status,
    questionCount: row.question_count,
    correctCount: row.correct_count,
    wrongCount: row.wrong_count,
    unansweredCount: row.unanswered_count,
    percentage: Number(row.percentage),
    startedAt: isoRequired(row.started_at),
    submittedAt: iso(row.submitted_at),
    durationSeconds: row.duration_seconds,
    expiresAt: iso(row.expires_at),
    voidedAt: iso(row.voided_at),
    voidReason: row.void_reason,
    extendedSeconds: row.extended_seconds,
    pendingReviewCount: row.pending_review_count ?? 0,
    subjectId: row.subject_id ?? null,
    midtermId: row.midterm_id ?? null,
    assignmentId: row.assignment_id ?? null,
  };
}

export function toState(row: AttemptRow): StoredAttemptState {
  return {
    id: row.id,
    studentId: row.student_id,
    status: row.status,
    questions: row.questions,
    startedAt: new Date(row.started_at),
    submittedAt: row.submitted_at ? new Date(row.submitted_at) : null,
    expiresAt: row.expires_at ? new Date(row.expires_at) : null,
    draftAnswers: row.draft_answers ?? [],
    currentIndex: row.current_index ?? 0,
    voidedAt: row.voided_at ? new Date(row.voided_at) : null,
    grade: null,
    subjectId: row.subject_id ?? null,
    chapterId: row.chapter_id ?? null,
    midtermId: row.midterm_id ?? null,
    assignmentId: row.assignment_id ?? null,
  };
}

export function toGradedResponse(row: ResponseRow): GradedResponse {
  return {
    position: row.position,
    questionId: row.question_id,
    categoryId: row.category_id,
    concept: row.concept,
    difficulty: row.difficulty,
    questionKind: normalizeQuestionKind(row.question_kind),
    prompt: row.prompt,
    options: row.options ?? [],
    selectedOption: row.selected_option ?? null,
    correctOption: row.correct_option ?? -1,
    answerText: row.answer_text ?? null,
    isCorrect: row.is_correct ?? false,
    gradingStatus: row.grading_status === 'pending_review' ? 'pending_review' : 'graded',
    awardedMarks: Number(row.awarded_marks ?? 0) || 0,
    feedback: row.feedback ?? null,
    expectedAnswer: row.expected_answer ?? null,
    timeSpentSeconds: row.time_spent_seconds ?? 0,
  };
}
