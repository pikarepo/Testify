import { BadRequestError, ConflictError, NotFoundError } from '../../errors/app-error';
import { Score } from '../../value-objects/score.vo';
import type { Difficulty, QuestionKind } from '../quiz/quiz.types';
import { DIFFICULTY_LEVELS, normalizeQuestionKind, QUESTION_KINDS } from '../quiz/quiz.types';
import type {
  AttemptGrade,
  AttemptQuestionSnapshot,
  AttemptState,
  AttemptStatus,
  ConceptResult,
  DifficultyResult,
  GradedResponse,
  QuestionKindResult,
  SubmittedAnswer,
} from './attempt.types';

export interface StartAttemptInput {
  id: string;
  studentId: string;
  questions: AttemptQuestionSnapshot[];
  startedAt: Date;
  expiresAt?: Date | null;
}

const DIFFICULTY_ORDER: readonly Difficulty[] = DIFFICULTY_LEVELS;
const MAX_ANSWER_TEXT_LENGTH = 4000;

function percentage(correct: number, total: number): number {
  return Score.percentageOf(correct, total);
}

/** Shared by answer submission and review so alternatives compare consistently. */
function normalizeAnswerText(value: string | null | undefined): string {
  return (value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function answerAlternatives(expectedAnswer: string | null | undefined): string[] {
  if (typeof expectedAnswer !== 'string' || expectedAnswer.trim() === '') return [];
  // Split before normalising: `|` is punctuation and would otherwise be stripped.
  return expectedAnswer
    .split('|')
    .map((alternative) => normalizeAnswerText(alternative))
    .filter((alternative) => alternative.length > 0);
}

function isAnswered(response: GradedResponse): boolean {
  if (normalizeQuestionKind(response.questionKind) === 'mcq') {
    return response.selectedOption !== null;
  }
  return normalizeAnswerText(response.answerText).length > 0;
}

function buildConceptResults(responses: GradedResponse[]): ConceptResult[] {
  const groups = new Map<string, ConceptResult>();
  for (const response of responses) {
    const key = `${response.categoryId}::${response.concept}`;
    const entry =
      groups.get(key) ??
      ({
        categoryId: response.categoryId,
        concept: response.concept,
        total: 0,
        correct: 0,
        percentage: 0,
      } satisfies ConceptResult);
    entry.total += 1;
    if (response.isCorrect) entry.correct += 1;
    groups.set(key, entry);
  }
  return [...groups.values()]
    .map((entry) => ({ ...entry, percentage: percentage(entry.correct, entry.total) }))
    .sort((a, b) => a.percentage - b.percentage || a.concept.localeCompare(b.concept));
}

function buildQuestionKindResults(responses: GradedResponse[]): QuestionKindResult[] {
  const groups = new Map<QuestionKind, QuestionKindResult>();
  for (const response of responses) {
    const questionKind = normalizeQuestionKind(response.questionKind);
    const entry =
      groups.get(questionKind) ??
      ({
        questionKind,
        total: 0,
        correct: 0,
        pending: 0,
        percentage: 0,
      } satisfies QuestionKindResult);
    if (response.gradingStatus === 'pending_review') {
      entry.pending += 1;
    } else {
      entry.total += 1;
      if (response.isCorrect) entry.correct += 1;
    }
    groups.set(questionKind, entry);
  }
  return [...QUESTION_KINDS]
    .filter((questionKind) => groups.has(questionKind))
    .map((questionKind) => {
      const entry = groups.get(questionKind)!;
      return { ...entry, percentage: percentage(entry.correct, entry.total) };
    });
}

function copyQuestions(questions: AttemptQuestionSnapshot[]): AttemptQuestionSnapshot[] {
  return questions.map((question) => ({ ...question, options: [...question.options] }));
}

function copyGrade(grade: AttemptGrade | null): AttemptGrade | null {
  if (!grade) return null;
  return {
    ...grade,
    pendingReviewCount: grade.pendingReviewCount ?? 0,
    gradedCount: grade.gradedCount ?? grade.total,
    concepts: (grade.concepts ?? []).map((concept) => ({ ...concept })),
    difficulties: (grade.difficulties ?? []).map((difficulty) => ({ ...difficulty })),
    byQuestionKind: (grade.byQuestionKind ?? []).map((result) => ({ ...result })),
    responses: (grade.responses ?? []).map((response) => ({
      ...response,
      options: [...(response.options ?? [])],
    })),
  };
}

/** Defensive copy: callers can never mutate the aggregate through a snapshot. */
function copyState(state: AttemptState): AttemptState {
  return {
    ...state,
    startedAt: new Date(state.startedAt),
    submittedAt: state.submittedAt ? new Date(state.submittedAt) : null,
    expiresAt: state.expiresAt ? new Date(state.expiresAt) : null,
    voidedAt: state.voidedAt ? new Date(state.voidedAt) : null,
    questions: copyQuestions(state.questions),
    draftAnswers: state.draftAnswers.map((answer) => ({ ...answer })),
    grade: copyGrade(state.grade),
  };
}

function buildDifficultyResults(responses: GradedResponse[]): DifficultyResult[] {
  const groups = new Map<Difficulty, DifficultyResult>();
  for (const response of responses) {
    const entry =
      groups.get(response.difficulty) ??
      ({
        difficulty: response.difficulty,
        total: 0,
        correct: 0,
        percentage: 0,
      } satisfies DifficultyResult);
    entry.total += 1;
    if (response.isCorrect) entry.correct += 1;
    groups.set(response.difficulty, entry);
  }
  return DIFFICULTY_ORDER.filter((difficulty) => groups.has(difficulty)).map((difficulty) => {
    const entry = groups.get(difficulty)!;
    return { ...entry, percentage: percentage(entry.correct, entry.total) };
  });
}

/** Pending reviews carry no score and must not inflate the grading denominator. */
function buildGrade(responses: GradedResponse[], durationSeconds: number): AttemptGrade {
  let correctCount = 0;
  let wrongCount = 0;
  let unansweredCount = 0;
  let pendingReviewCount = 0;

  for (const response of responses) {
    if (response.gradingStatus === 'pending_review') {
      pendingReviewCount += 1;
    } else if (!isAnswered(response)) {
      unansweredCount += 1;
    } else if (response.isCorrect) {
      correctCount += 1;
    } else {
      wrongCount += 1;
    }
  }

  const gradedResponses = responses.filter(
    (response) => response.gradingStatus !== 'pending_review',
  );
  const gradedCount = responses.length - pendingReviewCount;

  return {
    total: responses.length,
    correctCount,
    wrongCount,
    unansweredCount,
    pendingReviewCount,
    gradedCount,
    score: correctCount,
    percentage: percentage(correctCount, gradedCount),
    durationSeconds,
    concepts: buildConceptResults(gradedResponses),
    difficulties: buildDifficultyResults(gradedResponses),
    byQuestionKind: buildQuestionKindResults(responses),
    responses,
  };
}

function buildResponse(
  question: AttemptQuestionSnapshot,
  position: number,
  answer: SubmittedAnswer | undefined,
): GradedResponse {
  const questionKind = normalizeQuestionKind(question.questionKind);
  const answerText = answer?.answerText ?? null;
  const expectedAnswer = question.expectedAnswer ?? null;

  const response: GradedResponse = {
    position,
    questionId: question.questionId,
    categoryId: question.categoryId,
    concept: question.concept,
    difficulty: question.difficulty,
    type: question.type,
    questionKind,
    prompt: question.prompt,
    options: [...question.options],
    selectedOption: questionKind === 'mcq' ? (answer?.selectedOption ?? null) : null,
    correctOption: question.correctOption,
    answerText,
    isCorrect: false,
    gradingStatus: 'graded',
    awardedMarks: 0,
    feedback: null,
    expectedAnswer: questionKind === 'mcq' ? null : expectedAnswer,
    timeSpentSeconds: answer?.timeSpentSeconds ?? 0,
  };

  if (questionKind === 'long_answer') {
    return { ...response, gradingStatus: 'pending_review' };
  }

  if (questionKind === 'short_answer') {
    const normalizedAnswer = normalizeAnswerText(answerText);
    // A blank response is unanswered, not a review task.
    if (normalizedAnswer === '') return response;
    const alternatives = answerAlternatives(expectedAnswer);
    // Without a reference answer there is nothing to auto-grade.
    if (alternatives.length === 0) return { ...response, gradingStatus: 'pending_review' };
    const isCorrect = alternatives.includes(normalizedAnswer);
    return { ...response, isCorrect, awardedMarks: isCorrect ? 100 : 0 };
  }

  const selectedOption = response.selectedOption;
  const isCorrect = selectedOption !== null && selectedOption === question.correctOption;
  return { ...response, isCorrect, awardedMarks: isCorrect ? 100 : 0 };
}

/** Attempt aggregate: owns submission invariants and grading. */
export class Attempt {
  private constructor(private state: AttemptState) {}

  static start(input: StartAttemptInput): Attempt {
    if (input.questions.length === 0) {
      throw new BadRequestError('An attempt needs at least one question.');
    }
    return new Attempt({
      id: input.id,
      studentId: input.studentId,
      status: 'in_progress',
      questions: copyQuestions(input.questions),
      startedAt: new Date(input.startedAt),
      submittedAt: null,
      expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
      draftAnswers: [],
      voidedAt: null,
      grade: null,
    });
  }

  static restore(state: AttemptState): Attempt {
    return new Attempt(copyState(state));
  }

  get snapshot(): AttemptState {
    return copyState(this.state);
  }

  get status(): AttemptStatus {
    return this.state.status;
  }

  get studentId(): string {
    return this.state.studentId;
  }

  get expiresAt(): Date | null {
    return this.state.expiresAt;
  }

  get draftAnswers(): SubmittedAnswer[] {
    return this.state.draftAnswers.map((answer) => ({ ...answer }));
  }

  /** Draft autosaves are validated against the attempt's own question set. */
  saveDraft(answers: SubmittedAnswer[]): SubmittedAnswer[] {
    if (this.state.voidedAt) {
      throw new ConflictError('This attempt has been voided.');
    }
    if (this.state.status !== 'in_progress') {
      throw new ConflictError('Only an in-progress attempt can be saved.');
    }

    const questionIds = new Set(this.state.questions.map((question) => question.questionId));
    const seen = new Set<string>();
    const normalized: SubmittedAnswer[] = [];

    for (const answer of answers) {
      if (!questionIds.has(answer.questionId)) {
        throw new BadRequestError(`Question ${answer.questionId} is not part of this attempt.`);
      }
      if (seen.has(answer.questionId)) {
        throw new BadRequestError(`Duplicate answer for question ${answer.questionId}.`);
      }
      if (
        answer.selectedOption != null &&
        (!Number.isInteger(answer.selectedOption) ||
          answer.selectedOption < 0 ||
          answer.selectedOption > 3)
      ) {
        throw new BadRequestError('A selected option must be between 0 and 3 or null.');
      }
      if (!Number.isInteger(answer.timeSpentSeconds) || answer.timeSpentSeconds < 0) {
        throw new BadRequestError('Time spent must be a non-negative integer.');
      }
      if (answer.answerText != null) {
        if (typeof answer.answerText !== 'string') {
          throw new BadRequestError('Answer text must be a string or null.');
        }
        if (answer.answerText.length > MAX_ANSWER_TEXT_LENGTH) {
          throw new BadRequestError(
            `Answer text must be at most ${MAX_ANSWER_TEXT_LENGTH} characters.`,
          );
        }
      }
      seen.add(answer.questionId);
      normalized.push({ ...answer, selectedOption: answer.selectedOption ?? null });
    }

    this.state = { ...this.state, draftAnswers: normalized };
    return normalized.map((answer) => ({ ...answer }));
  }

  submit(answers: SubmittedAnswer[], submittedAt: Date): AttemptGrade {
    if (this.state.voidedAt) {
      throw new ConflictError('This attempt has been voided and can no longer be submitted.');
    }
    if (this.state.status === 'submitted') {
      throw new ConflictError('This attempt has already been submitted.');
    }
    if (submittedAt.getTime() < this.state.startedAt.getTime()) {
      throw new BadRequestError('Submission time cannot precede the attempt start.');
    }

    const answerByQuestion = new Map<string, SubmittedAnswer>();
    for (const answer of answers) {
      if (answerByQuestion.has(answer.questionId)) {
        throw new BadRequestError(`Duplicate answer for question ${answer.questionId}.`);
      }
      answerByQuestion.set(answer.questionId, answer);
    }

    const questionIds = new Set(this.state.questions.map((question) => question.questionId));
    for (const questionId of answerByQuestion.keys()) {
      if (!questionIds.has(questionId)) {
        throw new BadRequestError(`Question ${questionId} is not part of this attempt.`);
      }
    }

    const responses = this.state.questions.map((question, index) =>
      buildResponse(question, index + 1, answerByQuestion.get(question.questionId)),
    );

    const durationSeconds = Math.round(
      (submittedAt.getTime() - this.state.startedAt.getTime()) / 1000,
    );
    const grade = buildGrade(responses, durationSeconds);

    this.state = {
      ...this.state,
      status: 'submitted',
      submittedAt,
      draftAnswers: [],
      grade,
    };

    return copyGrade(grade)!;
  }
}

/**
 * Applies an instructor's decision to one pending written answer. Pure: the
 * input state is untouched and a fresh snapshot is returned.
 */
export function reviewResponse(
  state: AttemptState,
  questionId: string,
  awardedMarks: number,
  feedback: string | null,
): AttemptState {
  if (!Number.isFinite(awardedMarks) || awardedMarks < 0 || awardedMarks > 100) {
    throw new BadRequestError('Awarded marks must be between 0 and 100.');
  }
  if (state.status !== 'submitted' || !state.grade) {
    throw new ConflictError('Only a submitted attempt can be reviewed.');
  }
  const target = state.grade.responses.find((response) => response.questionId === questionId);
  if (!target) {
    throw new NotFoundError('The response to review was not found.');
  }
  if (target.gradingStatus !== 'pending_review') {
    throw new ConflictError('This response has already been graded.');
  }

  const responses = state.grade.responses.map((response) =>
    response.questionId === questionId
      ? {
          ...response,
          gradingStatus: 'graded' as const,
          isCorrect: awardedMarks >= 50,
          awardedMarks,
          feedback: feedback ?? null,
        }
      : { ...response, options: [...(response.options ?? [])] },
  );
  const grade = buildGrade(responses, state.grade.durationSeconds);

  return copyState({ ...state, grade });
}
