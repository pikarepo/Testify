import type {
  answerHintType,
  answerTextType,
  conceptType,
  expectedAnswerType,
  feedbackType,
  Id,
  optionsType,
  promptType,
  reasonType,
  titleType,
  urlInputType,
} from 'app-shared';
import {
  answerTextSchema,
  canonicalTextKey,
  coerceIntSchema,
  findDuplicateIndexes,
  optionIndexSchema,
  percentageSchema,
  positiveQuantitySchema,
  requireExistingReference,
  validateArrayLimits,
  validateDateRange,
  validateFutureDate,
  validateMinMax,
  validateNonEmptyString,
  validateStringLength,
} from 'app-shared';
import type { AttemptStatus, GradingStatus } from 'app-shared/literals';
import { AggregateRoot } from '../../aggregate-root';
import { BadRequestError, ConflictError, NotFoundError } from '../../errors/app-error';
import { Score } from '../../value-objects/score.vo';
import type { Difficulty, QuestionKind, QuestionType } from '../quiz/question-bank';
import { DIFFICULTY_LEVELS, normalizeQuestionKind, QUESTION_KINDS } from '../quiz/question-bank';
import { AnswerRecordedEvent } from './events/answer-recorded.event';
import { AttemptDraftSavedEvent } from './events/attempt-draft-saved.event';
import { AttemptExpiredEvent } from './events/attempt-expired.event';
import { AttemptExtendedEvent } from './events/attempt-extended.event';
import { AttemptResponseReviewedEvent } from './events/attempt-response-reviewed.event';
import { AttemptStartedEvent } from './events/attempt-started.event';
import { AttemptSubmittedEvent } from './events/attempt-submitted.event';
import { AttemptVoidedEvent } from './events/attempt-voided.event';

export type { AttemptStatus };

/** Rules that make a graded test comparable across the class. */
export interface ExamPolicy {
  durationMinutes: number;
  /** Seconds allowed per question; total = this × count (never a flat total). */
  secondsPerQuestion?: number;
  maxAttempts: number;
  passPercentage: number;
  lateGraceSeconds: number;
}

export interface AttemptQuestionSnapshot {
  questionId: Id;
  categoryId: Id;
  subjectId?: Id;
  chapterId?: Id;
  topicId?: Id;
  concept: conceptType;
  difficulty: Difficulty;
  /** Optional because attempts created before resume support have no type. */
  type?: QuestionType;
  /** Answer format; older snapshots omit it and are normalised to `mcq`. */
  questionKind: QuestionKind;
  /** Reference answer for auto-grading short answers (`|` separates alternatives). */
  expectedAnswer?: expectedAnswerType | null;
  /** Guidance shown to a reviewer for written answers. */
  answerHint?: answerHintType | null;
  prompt: promptType;
  options: optionsType;
  /** -1 for written questions that have no selectable correct option. */
  correctOption: number;
  imageUrl?: urlInputType | null;
  attachmentUrl?: urlInputType | null;
  attachmentTitle?: titleType | null;
}

export interface SubmittedAnswer {
  questionId: Id;
  selectedOption: number | null;
  timeSpentSeconds: number;
  /** Written response for short/long answer questions. */
  answerText?: answerTextType | null;
}

export interface GradedResponse {
  position: number;
  questionId: Id;
  categoryId: Id;
  concept: conceptType;
  difficulty: Difficulty;
  /** Conceptual style; optional because older snapshots/rows have none. */
  type?: QuestionType;
  questionKind: QuestionKind;
  prompt: promptType;
  options: optionsType;
  selectedOption: number | null;
  correctOption: number;
  answerText: answerTextType | null;
  isCorrect: boolean;
  gradingStatus: GradingStatus;
  awardedMarks: number;
  feedback: feedbackType | null;
  expectedAnswer: expectedAnswerType | null;
  timeSpentSeconds: number;
}

export interface ConceptResult {
  categoryId: Id;
  concept: conceptType;
  total: number;
  correct: number;
  percentage: number;
}

export interface DifficultyResult {
  difficulty: Difficulty;
  total: number;
  correct: number;
  percentage: number;
}

export interface QuestionKindResult {
  questionKind: QuestionKind;
  /** Graded responses only; pending reviews are reported separately. */
  total: number;
  correct: number;
  pending: number;
  percentage: number;
}

export interface AttemptGrade {
  total: number;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  /** Written answers awaiting an instructor's decision. */
  pendingReviewCount: number;
  /** Responses that can be scored immediately (`total - pendingReviewCount`). */
  gradedCount: number;
  score: number;
  percentage: number;
  durationSeconds: number;
  concepts: ConceptResult[];
  difficulties: DifficultyResult[];
  byQuestionKind: QuestionKindResult[];
  responses: GradedResponse[];
}

export interface AttemptState {
  id: Id;
  studentId: Id;
  status: AttemptStatus;
  questions: AttemptQuestionSnapshot[];
  startedAt: Date;
  submittedAt: Date | null;
  expiresAt: Date | null;
  draftAnswers: SubmittedAnswer[];
  /** 0-based position of the question being answered. Absent on legacy snapshots. */
  currentIndex?: number;
  voidedAt?: Date | null;
  grade: AttemptGrade | null;
}

export interface StartAttemptInput {
  id: Id;
  studentId: Id;
  questions: AttemptQuestionSnapshot[];
  startedAt: Date;
  expiresAt?: Date | null;
}

const DIFFICULTY_ORDER: readonly Difficulty[] = DIFFICULTY_LEVELS;
const MAX_ANSWER_TEXT_LENGTH = 4000;
const REVIEW_PASS_MARK = 50;

function percentage(correct: number, total: number): number {
  return Score.percentageOf(correct, total);
}

/** Shared by answer submission and review so alternatives compare consistently. */
function normalizeAnswerText(value: answerTextType | null | undefined): answerTextType {
  if (!validateNonEmptyString(value)) return '' as answerTextType;
  // Shared canonical key (NFC + collapse + trim + lower) plus punctuation strip,
  // which the shared key does not do. Order matters for grading equality.
  const stripped = value.replace(/[^\p{L}\p{N}\s]/gu, '');
  return canonicalTextKey(stripped) as answerTextType;
}

function answerAlternatives(
  expectedAnswer: expectedAnswerType | null | undefined,
): answerTextType[] {
  if (!validateNonEmptyString(expectedAnswer)) return [];
  // Split before normalising: `|` is punctuation and would otherwise be stripped.
  const rawAlternatives = expectedAnswer.split('|');
  const normalizedAlternatives = rawAlternatives.map((alternative) =>
    normalizeAnswerText(alternative),
  );
  return normalizedAlternatives.filter((alternative) => validateNonEmptyString(alternative));
}

function isWholeNumber(value: number): boolean {
  const isFiniteNumber = validateMinMax(value, value);
  if (!isFiniteNumber) return false;
  const parsed = coerceIntSchema.safeParse(value);
  if (!parsed.success) return false;
  return parsed.data === value;
}

function awardedMarksFor(isCorrect: boolean): number {
  if (isCorrect) return 100;
  return 0;
}

function assertNoDuplicateAnswers(answers: SubmittedAnswer[]): void {
  const duplicateIndexes = findDuplicateIndexes(answers, (answer) => answer.questionId);
  if (duplicateIndexes.length === 0) return;
  const firstDuplicate = answers[duplicateIndexes[0] ?? 0];
  throw new BadRequestError(`Duplicate answer for question ${firstDuplicate?.questionId}.`);
}

function isAnswered(response: GradedResponse): boolean {
  if (normalizeQuestionKind(response.questionKind) === 'mcq') {
    return response.selectedOption !== null;
  }
  return validateNonEmptyString(normalizeAnswerText(response.answerText));
}

function buildConceptResults(responses: GradedResponse[]): ConceptResult[] {
  const groups = createConceptGroups(responses);
  const results = convertConceptGroups(groups);
  return sortConceptResults(results);
}

function createConceptGroups(responses: GradedResponse[]): Map<string, ConceptResult> {
  const groups = new Map<string, ConceptResult>();
  for (const response of responses) {
    const group = getOrCreateConceptGroup(groups, response);
    addToConceptGroup(group, response);
  }
  return groups;
}

function getOrCreateConceptGroup(
  groups: Map<string, ConceptResult>,
  response: GradedResponse,
): ConceptResult {
  const key = `${response.categoryId}::${response.concept}`;
  const existingGroup = groups.get(key);
  if (existingGroup) return existingGroup;
  const newGroup: ConceptResult = {
    categoryId: response.categoryId,
    concept: response.concept,
    total: 0,
    correct: 0,
    percentage: 0,
  };
  groups.set(key, newGroup);
  return newGroup;
}

function addToConceptGroup(group: ConceptResult, response: GradedResponse): void {
  group.total += 1;
  if (response.isCorrect) group.correct += 1;
}

function convertConceptGroups(groups: Map<string, ConceptResult>): ConceptResult[] {
  const results: ConceptResult[] = [];
  for (const group of groups.values()) {
    results.push(toConceptResult(group));
  }
  return results;
}

function toConceptResult(group: ConceptResult): ConceptResult {
  const computedPercentage = percentage(group.correct, group.total);
  return { ...group, percentage: computedPercentage };
}

function sortConceptResults(results: ConceptResult[]): ConceptResult[] {
  const sorted = [...results];
  sorted.sort((a, b) => compareConceptResults(a, b));
  return sorted;
}

function compareConceptResults(a: ConceptResult, b: ConceptResult): number {
  const percentageDifference = a.percentage - b.percentage;
  if (percentageDifference !== 0) return percentageDifference;
  return a.concept.localeCompare(b.concept);
}

function buildQuestionKindResults(responses: GradedResponse[]): QuestionKindResult[] {
  const groups = createQuestionKindGroups(responses);
  return toQuestionKindResults(groups);
}

function createQuestionKindGroups(
  responses: GradedResponse[],
): Map<QuestionKind, QuestionKindResult> {
  const groups = new Map<QuestionKind, QuestionKindResult>();
  for (const response of responses) {
    const group = getOrCreateQuestionKindGroup(groups, response);
    addToQuestionKindGroup(group, response);
  }
  return groups;
}

function getOrCreateQuestionKindGroup(
  groups: Map<QuestionKind, QuestionKindResult>,
  response: GradedResponse,
): QuestionKindResult {
  const questionKind = normalizeQuestionKind(response.questionKind);
  const existingGroup = groups.get(questionKind);
  if (existingGroup) return existingGroup;
  const newGroup: QuestionKindResult = {
    questionKind,
    total: 0,
    correct: 0,
    pending: 0,
    percentage: 0,
  };
  groups.set(questionKind, newGroup);
  return newGroup;
}

function addToQuestionKindGroup(group: QuestionKindResult, response: GradedResponse): void {
  if (response.gradingStatus === 'pending_review') {
    group.pending += 1;
    return;
  }
  group.total += 1;
  if (response.isCorrect) group.correct += 1;
}

function toQuestionKindResults(
  groups: Map<QuestionKind, QuestionKindResult>,
): QuestionKindResult[] {
  const results: QuestionKindResult[] = [];
  for (const questionKind of QUESTION_KINDS) {
    const group = groups.get(questionKind);
    if (!group) continue;
    results.push(toQuestionKindResult(group));
  }
  return results;
}

function toQuestionKindResult(group: QuestionKindResult): QuestionKindResult {
  const computedPercentage = percentage(group.correct, group.total);
  return { ...group, percentage: computedPercentage };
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
    concepts: copyConcepts(grade.concepts),
    difficulties: copyDifficulties(grade.difficulties),
    byQuestionKind: copyQuestionKindResults(grade.byQuestionKind),
    responses: copyGradedResponses(grade.responses),
  };
}

function copyConcepts(concepts: ConceptResult[] | undefined): ConceptResult[] {
  const copied: ConceptResult[] = [];
  for (const concept of concepts ?? []) {
    copied.push({ ...concept });
  }
  return copied;
}

function copyDifficulties(difficulties: DifficultyResult[] | undefined): DifficultyResult[] {
  const copied: DifficultyResult[] = [];
  for (const difficulty of difficulties ?? []) {
    copied.push({ ...difficulty });
  }
  return copied;
}

function copyQuestionKindResults(results: QuestionKindResult[] | undefined): QuestionKindResult[] {
  const copied: QuestionKindResult[] = [];
  for (const result of results ?? []) {
    copied.push({ ...result });
  }
  return copied;
}

function copyGradedResponses(responses: GradedResponse[] | undefined): GradedResponse[] {
  const copied: GradedResponse[] = [];
  for (const response of responses ?? []) {
    copied.push(copyGradedResponse(response));
  }
  return copied;
}

function copyGradedResponse(response: GradedResponse): GradedResponse {
  const copiedOptions = [...(response.options ?? [])];
  return { ...response, options: copiedOptions };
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
    currentIndex: state.currentIndex ?? 0,
    grade: copyGrade(state.grade),
  };
}

function buildDifficultyResults(responses: GradedResponse[]): DifficultyResult[] {
  const groups = createDifficultyGroups(responses);
  return toDifficultyResults(groups);
}

function createDifficultyGroups(responses: GradedResponse[]): Map<Difficulty, DifficultyResult> {
  const groups = new Map<Difficulty, DifficultyResult>();
  for (const response of responses) {
    const group = getOrCreateDifficultyGroup(groups, response);
    addToDifficultyGroup(group, response);
  }
  return groups;
}

function getOrCreateDifficultyGroup(
  groups: Map<Difficulty, DifficultyResult>,
  response: GradedResponse,
): DifficultyResult {
  const existingGroup = groups.get(response.difficulty);
  if (existingGroup) return existingGroup;
  const newGroup: DifficultyResult = {
    difficulty: response.difficulty,
    total: 0,
    correct: 0,
    percentage: 0,
  };
  groups.set(response.difficulty, newGroup);
  return newGroup;
}

function addToDifficultyGroup(group: DifficultyResult, response: GradedResponse): void {
  group.total += 1;
  if (response.isCorrect) group.correct += 1;
}

function toDifficultyResults(groups: Map<Difficulty, DifficultyResult>): DifficultyResult[] {
  const results: DifficultyResult[] = [];
  for (const difficulty of DIFFICULTY_ORDER) {
    const group = groups.get(difficulty);
    if (!group) continue;
    results.push(toDifficultyResult(group));
  }
  return results;
}

function toDifficultyResult(group: DifficultyResult): DifficultyResult {
  const computedPercentage = percentage(group.correct, group.total);
  return { ...group, percentage: computedPercentage };
}
/** Pending reviews carry no score and must not inflate the grading denominator. */
function countGradedResponses(responses: GradedResponse[]) {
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

  return { correctCount, wrongCount, unansweredCount, pendingReviewCount };
}

function buildGrade(responses: GradedResponse[], durationSeconds: number): AttemptGrade {
  const counts = countGradedResponses(responses);
  const gradedResponses = responses.filter(
    (response) => response.gradingStatus !== 'pending_review',
  );
  const gradedCount = responses.length - counts.pendingReviewCount;

  return {
    total: responses.length,
    correctCount: counts.correctCount,
    wrongCount: counts.wrongCount,
    unansweredCount: counts.unansweredCount,
    pendingReviewCount: counts.pendingReviewCount,
    gradedCount,
    score: counts.correctCount,
    percentage: percentage(counts.correctCount, gradedCount),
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
    return gradeShortAnswer(response, answerText, expectedAnswer);
  }

  return gradeMultipleChoice(response, question);
}

function gradeShortAnswer(
  response: GradedResponse,
  answerText: answerTextType | null,
  expectedAnswer: expectedAnswerType | null,
): GradedResponse {
  const normalizedAnswer = normalizeAnswerText(answerText);
  // A blank response is unanswered, not a review task.
  if (normalizedAnswer === '') return response;
  const alternatives = answerAlternatives(expectedAnswer);
  // Without a reference answer there is nothing to auto-grade.
  if (!validateArrayLimits(alternatives, { min: 1 })) {
    return { ...response, gradingStatus: 'pending_review' };
  }
  const isCorrect = alternatives.includes(normalizedAnswer);
  const awardedMarks = awardedMarksFor(isCorrect);
  return { ...response, isCorrect, awardedMarks };
}

function gradeMultipleChoice(
  response: GradedResponse,
  question: AttemptQuestionSnapshot,
): GradedResponse {
  const selectedOption = response.selectedOption;
  const isCorrect = selectedOption !== null && selectedOption === question.correctOption;
  const awardedMarks = awardedMarksFor(isCorrect);
  return { ...response, isCorrect, awardedMarks };
}
/**
 * Attempt aggregate: owns the answer set, submission invariants and grading.
 * Every state change raises exactly one event, which `pullEvents` drains.
 */
export class Attempt extends AggregateRoot {
  private constructor(private state: AttemptState) {
    super();
  }

  /** Builds a new attempt and raises `AttemptStartedEvent` once. */
  static create(input: StartAttemptInput): Attempt {
    if (!validateArrayLimits(input.questions, { min: 1 })) {
      throw new BadRequestError('An attempt needs at least one question.');
    }
    const startedAt = new Date(input.startedAt);
    const attempt = new Attempt({
      id: input.id,
      studentId: input.studentId,
      status: 'in_progress',
      questions: copyQuestions(input.questions),
      startedAt,
      submittedAt: null,
      expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
      draftAnswers: [],
      currentIndex: 0,
      voidedAt: null,
      grade: null,
    });
    attempt.raise(
      new AttemptStartedEvent(
        {
          attemptId: attempt.state.id,
          studentId: attempt.state.studentId,
          questionCount: attempt.state.questions.length,
          startedAt: startedAt.toISOString(),
        },
        startedAt,
      ),
    );
    return attempt;
  }

  /** Kept as the older name for `create`. */
  static start(input: StartAttemptInput): Attempt {
    return Attempt.create(input);
  }

  /**
   * Rebuilds an attempt from stored rows. It validates nothing and raises no
   * event: persisted state is trusted by definition.
   */
  static rehydrate(state: AttemptState): Attempt {
    return new Attempt(copyState(state));
  }

  /** Kept as the older name for `rehydrate`. */
  static restore(state: AttemptState): Attempt {
    return Attempt.rehydrate(state);
  }

  get id(): Id {
    return this.state.id;
  }

  get snapshot(): AttemptState {
    return copyState(this.state);
  }

  get status(): AttemptStatus {
    return this.state.status;
  }

  get studentId(): Id {
    return this.state.studentId;
  }

  get expiresAt(): Date | null {
    return this.state.expiresAt;
  }

  get draftAnswers(): SubmittedAnswer[] {
    return this.state.draftAnswers.map((answer) => ({ ...answer }));
  }

  /** Saved question position; legacy snapshots without one resume at the first question. */
  get currentIndex(): number {
    return this.state.currentIndex ?? 0;
  }

  /** Draft autosaves are validated against the attempt's own question set. */
  saveDraft(
    answers: SubmittedAnswer[],
    savedAt: Date = new Date(),
    currentIndex?: number,
  ): SubmittedAnswer[] {
    this.assertWritable('Only an in-progress attempt can be saved.');

    assertNoDuplicateAnswers(answers);
    const allowedQuestionIds = new Set(this.state.questions.map((q) => q.questionId));
    const normalized: SubmittedAnswer[] = answers.map((answer) =>
      this.assertAnswer(answer, allowedQuestionIds),
    );

    // The position is optional for legacy callers; when sent it is clamped to
    // the attempt's own question list so a stale client cannot strand the
    // student past the last question.
    let savedCurrentIndex = this.state.currentIndex ?? 0;
    if (currentIndex !== undefined) {
      if (!Number.isInteger(currentIndex) || currentIndex < 0) {
        throw new BadRequestError('currentIndex must be a non-negative whole number.');
      }
      savedCurrentIndex = Math.min(currentIndex, Math.max(0, this.state.questions.length - 1));
    }

    this.state = { ...this.state, draftAnswers: normalized, currentIndex: savedCurrentIndex };
    this.raise(
      new AttemptDraftSavedEvent(
        {
          attemptId: this.state.id,
          studentId: this.state.studentId,
          answerCount: normalized.length,
          savedAt: savedAt.toISOString(),
        },
        savedAt,
      ),
    );
    return normalized.map((answer) => ({ ...answer }));
  }

  /**
   * Records one answer and raises `AnswerRecordedEvent` once. A second answer
   * for the same question replaces the first, so the draft keeps one row per
   * question.
   */
  recordAnswer(answer: SubmittedAnswer, recordedAt: Date = new Date()): SubmittedAnswer {
    this.assertWritable('Only an in-progress attempt can record an answer.');
    const allowedQuestionIds = new Set(this.state.questions.map((q) => q.questionId));
    const normalized = this.assertAnswer(answer, allowedQuestionIds);
    const kept = this.state.draftAnswers.filter(
      (current) => current.questionId !== normalized.questionId,
    );
    this.state = { ...this.state, draftAnswers: [...kept, normalized] };
    this.raiseAnswerRecorded(normalized, recordedAt);
    return { ...normalized };
  }

  review(
    reviewerId: Id,
    questionId: Id,
    awardedMarks: number,
    feedback: feedbackType | null,
    reviewedAt: Date = new Date(),
  ): AttemptGrade {
    if (!validateNonEmptyString(reviewerId)) {
      throw new BadRequestError('The reviewer id is required.');
    }
    const next = reviewResponse(this.state, questionId, awardedMarks, feedback);
    this.state = next;
    this.raise(
      new AttemptResponseReviewedEvent(
        {
          attemptId: this.state.id,
          questionId,
          reviewerId: reviewerId.trim(),
          awardedMarks,
          feedback: feedback ?? null,
          reviewedAt: reviewedAt.toISOString(),
        },
        reviewedAt,
      ),
    );

    const grade = copyGrade(next.grade);
    if (!grade) throw new BadRequestError('The grade is missing.');
    return grade;
  }

  /** Read-only copy of the recorded answers. Mutating it cannot touch the state. */
  answersSnapshot(): ReadonlyArray<{
    questionId: Id;
    selectedOption: number | null;
    timeSpentSeconds: number;
    answerText?: answerTextType | null;
  }> {
    return this.state.draftAnswers.map((answer) => ({ ...answer }));
  }

  extend(expiresAt: Date, extendedSeconds: number, extendedAt: Date = new Date()): void {
    if (this.state.status !== 'in_progress') {
      throw new ConflictError('Only an in-progress attempt can be extended.');
    }
    if (this.state.voidedAt) {
      throw new ConflictError('This attempt is already closed.');
    }
    const secondsIsAtLeastOne = validateMinMax(1, extendedSeconds);
    const secondsIsWhole = positiveQuantitySchema.safeParse(extendedSeconds).success;
    if (!secondsIsAtLeastOne || !secondsIsWhole) {
      throw new BadRequestError('Extended seconds must be a positive whole number.');
    }
    const deadlineIsFuture = validateFutureDate(expiresAt, extendedAt);
    if (!deadlineIsFuture) {
      throw new BadRequestError('The new deadline must be in the future.');
    }
    const previous = this.state.expiresAt;
    if (previous) {
      const deadlineIsLater = validateDateRange(previous, expiresAt);
      if (!deadlineIsLater) {
        throw new BadRequestError('The new deadline must be later than the current deadline.');
      }
    }

    this.state = { ...this.state, expiresAt: new Date(expiresAt) };
    this.raise(
      new AttemptExtendedEvent(
        {
          attemptId: this.state.id,
          studentId: this.state.studentId,
          previousExpiresAt: previous?.toISOString() ?? null,
          expiresAt: expiresAt.toISOString(),
          extendedSeconds,
          extendedAt: extendedAt.toISOString(),
        },
        extendedAt,
      ),
    );
  }

  /**
   * Closes an attempt after its deadline. Only an attempt that is past its own
   * `expiresAt` can expire, and it closes exactly once.
   */
  expire(expiredAt: Date = new Date()): void {
    if (this.state.status === 'submitted') {
      throw new ConflictError('A submitted attempt cannot expire.');
    }
    if (this.state.voidedAt) {
      throw new ConflictError('This attempt is already closed.');
    }
    if (!validateDateRange(this.state.startedAt, expiredAt, { allowEqual: true })) {
      throw new BadRequestError('An attempt cannot expire before it starts.');
    }
    const expiresAt = this.state.expiresAt;
    if (!expiresAt) {
      throw new BadRequestError('This attempt has no deadline.');
    }
    if (!validateDateRange(expiresAt, expiredAt, { allowEqual: true })) {
      throw new BadRequestError('This attempt has not reached its deadline yet.');
    }

    this.state = { ...this.state, voidedAt: new Date(expiredAt) };
    this.raise(
      new AttemptExpiredEvent(
        {
          attemptId: this.state.id,
          studentId: this.state.studentId,
          expiresAt: expiresAt.toISOString(),
          expiredAt: expiredAt.toISOString(),
        },
        expiredAt,
      ),
    );
  }

  submit(answers: SubmittedAnswer[], submittedAt: Date): AttemptGrade {
    if (this.state.voidedAt) {
      throw new ConflictError('This attempt has been voided and can no longer be submitted.');
    }
    if (this.state.status === 'submitted') {
      throw new ConflictError('This attempt has already been submitted.');
    }
    if (!validateDateRange(this.state.startedAt, submittedAt, { allowEqual: true })) {
      throw new BadRequestError('Submission time cannot precede the attempt start.');
    }

    assertNoDuplicateAnswers(answers);
    const answerByQuestion = new Map<string, SubmittedAnswer>(
      answers.map((answer) => [answer.questionId, answer]),
    );

    const allowedQuestionIds = new Set(this.state.questions.map((q) => q.questionId));
    for (const questionId of answerByQuestion.keys()) {
      if (!requireExistingReference(questionId, allowedQuestionIds)) {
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

    this.raise(
      new AttemptSubmittedEvent(
        {
          attemptId: this.state.id,
          studentId: this.state.studentId,
          correctCount: grade.correctCount,
          wrongCount: grade.wrongCount,
          unansweredCount: grade.unansweredCount,
          pendingReviewCount: grade.pendingReviewCount,
          percentage: grade.percentage,
          submittedAt: submittedAt.toISOString(),
        },
        submittedAt,
      ),
    );

    const copied = copyGrade(grade);
    if (!copied) throw new BadRequestError('The grade is missing.');
    return copied;
  }

  voidAttempt(
    actorId: Id | null,
    reason: reasonType | null = null,
    voidedAt: Date = new Date(),
  ): void {
    if (this.state.status === 'submitted') {
      throw new ConflictError('A submitted attempt cannot be voided.');
    }
    if (this.state.voidedAt) {
      throw new ConflictError('This attempt is already voided.');
    }
    if (!validateDateRange(this.state.startedAt, voidedAt, { allowEqual: true })) {
      throw new BadRequestError('An attempt cannot be voided before it starts.');
    }

    let cleanReason: reasonType | null = null;
    if (validateNonEmptyString(reason)) {
      cleanReason = reason.trim();
    }
    this.state = { ...this.state, voidedAt: new Date(voidedAt) };
    this.raise(
      new AttemptVoidedEvent(
        {
          attemptId: this.state.id,
          studentId: this.state.studentId,
          voidedBy: actorId,
          reason: cleanReason,
          voidedAt: voidedAt.toISOString(),
        },
        voidedAt,
      ),
    );
  }

  /** Both writing methods need a live, unclosed attempt. */
  private assertWritable(message: string): void {
    if (this.state.voidedAt) {
      throw new ConflictError('This attempt has been voided.');
    }
    if (this.state.status !== 'in_progress') {
      throw new ConflictError(message);
    }
  }

  /** One answer must belong to this attempt and stay in range. */
  private assertAnswer(
    answer: SubmittedAnswer,
    allowedQuestionIds: ReadonlySet<string>,
  ): SubmittedAnswer {
    if (!requireExistingReference(answer.questionId, allowedQuestionIds)) {
      throw new BadRequestError(`Question ${answer.questionId} is not part of this attempt.`);
    }
    if (answer.selectedOption != null) {
      if (!isWholeNumber(answer.selectedOption)) {
        throw new BadRequestError('A selected option must be a whole number or null.');
      }
      if (!optionIndexSchema.safeParse(answer.selectedOption).success) {
        throw new BadRequestError('A selected option must be between 0 and 3 or null.');
      }
    }
    if (!positiveQuantitySchema.safeParse(answer.timeSpentSeconds).success) {
      throw new BadRequestError('Time spent must be a non-negative integer.');
    }
    if (answer.answerText != null) {
      const textIsString = validateStringLength(answer.answerText, 0, Number.POSITIVE_INFINITY);
      if (!textIsString) {
        throw new BadRequestError('Answer text must be a string or null.');
      }
      const textIsWithinSchema = answerTextSchema.safeParse(answer.answerText).success;
      const textIsWithinLimit =
        textIsWithinSchema && validateStringLength(answer.answerText, 0, MAX_ANSWER_TEXT_LENGTH);
      if (!textIsWithinLimit) {
        throw new BadRequestError(
          `Answer text must be at most ${MAX_ANSWER_TEXT_LENGTH} characters.`,
        );
      }
    }
    return { ...answer, selectedOption: answer.selectedOption ?? null };
  }
  private raiseAnswerRecorded(answer: SubmittedAnswer, recordedAt: Date): void {
    this.raise(
      new AnswerRecordedEvent(
        {
          attemptId: this.state.id,
          questionId: answer.questionId,
          selectedOption: answer.selectedOption,
          recordedAt: recordedAt.toISOString(),
        },
        recordedAt,
      ),
    );
  }
}

/**
 * Applies an instructor's decision to one pending written answer. Pure: the
 * input state is untouched and a fresh snapshot is returned.
 */
export function reviewResponse(
  state: AttemptState,
  questionId: Id,
  awardedMarks: number,
  feedback: feedbackType | null,
): AttemptState {
  if (!percentageSchema.safeParse(awardedMarks).success) {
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
    applyReviewToResponse(response, questionId, awardedMarks, feedback),
  );
  const grade = buildGrade(responses, state.grade.durationSeconds);

  return copyState({ ...state, grade });
}

function applyReviewToResponse(
  response: GradedResponse,
  questionId: Id,
  awardedMarks: number,
  feedback: feedbackType | null,
): GradedResponse {
  if (response.questionId !== questionId) {
    return copyGradedResponse(response);
  }
  const isCorrect = awardedMarks >= REVIEW_PASS_MARK;
  return {
    ...response,
    gradingStatus: 'graded' as const,
    isCorrect,
    awardedMarks,
    feedback: feedback ?? null,
  };
}
