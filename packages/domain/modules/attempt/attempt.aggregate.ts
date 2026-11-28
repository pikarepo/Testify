import { BadRequestError, ConflictError } from '../../errors/app-error';
import { Score } from '../../value-objects/score.vo';
import type {
  AttemptGrade,
  AttemptQuestionSnapshot,
  AttemptState,
  AttemptStatus,
  ConceptResult,
  DifficultyResult,
  GradedResponse,
  SubmittedAnswer,
} from './attempt.types';
import type { Difficulty } from '../quiz/quiz.types';

export interface StartAttemptInput {
  id: string;
  studentId: string;
  questions: AttemptQuestionSnapshot[];
  startedAt: Date;
  expiresAt?: Date | null;
}

const DIFFICULTY_ORDER: Difficulty[] = ['easy', 'moderate', 'difficult'];

function percentage(correct: number, total: number): number {
  return Score.percentageOf(correct, total);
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

function copyQuestions(questions: AttemptQuestionSnapshot[]): AttemptQuestionSnapshot[] {
  return questions.map((question) => ({ ...question, options: [...question.options] }));
}

function copyGrade(grade: AttemptGrade | null): AttemptGrade | null {
  if (!grade) return null;
  return {
    ...grade,
    concepts: grade.concepts.map((concept) => ({ ...concept })),
    difficulties: grade.difficulties.map((difficulty) => ({ ...difficulty })),
    responses: grade.responses.map((response) => ({ ...response, options: [...response.options] })),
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
      ({ difficulty: response.difficulty, total: 0, correct: 0, percentage: 0 } satisfies DifficultyResult);
    entry.total += 1;
    if (response.isCorrect) entry.correct += 1;
    groups.set(response.difficulty, entry);
  }
  return DIFFICULTY_ORDER.filter((difficulty) => groups.has(difficulty)).map((difficulty) => {
    const entry = groups.get(difficulty)!;
    return { ...entry, percentage: percentage(entry.correct, entry.total) };
  });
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
        answer.selectedOption !== null &&
        (!Number.isInteger(answer.selectedOption) ||
          answer.selectedOption < 0 ||
          answer.selectedOption > 3)
      ) {
        throw new BadRequestError('A selected option must be between 0 and 3 or null.');
      }
      if (!Number.isInteger(answer.timeSpentSeconds) || answer.timeSpentSeconds < 0) {
        throw new BadRequestError('Time spent must be a non-negative integer.');
      }
      seen.add(answer.questionId);
      normalized.push({ ...answer });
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

    let correctCount = 0;
    let wrongCount = 0;
    let unansweredCount = 0;

    const responses: GradedResponse[] = this.state.questions.map((question, index) => {
      const answer = answerByQuestion.get(question.questionId);
      const selectedOption = answer?.selectedOption ?? null;
      const isCorrect = selectedOption !== null && selectedOption === question.correctOption;
      if (selectedOption === null) unansweredCount += 1;
      else if (isCorrect) correctCount += 1;
      else wrongCount += 1;

      return {
        position: index + 1,
        questionId: question.questionId,
        categoryId: question.categoryId,
        concept: question.concept,
        difficulty: question.difficulty,
        prompt: question.prompt,
        options: [...question.options],
        selectedOption,
        correctOption: question.correctOption,
        isCorrect,
        timeSpentSeconds: answer?.timeSpentSeconds ?? 0,
      };
    });

    const total = this.state.questions.length;
    const durationSeconds = Math.round(
      (submittedAt.getTime() - this.state.startedAt.getTime()) / 1000,
    );

    const grade: AttemptGrade = {
      total,
      correctCount,
      wrongCount,
      unansweredCount,
      score: correctCount,
      percentage: percentage(correctCount, total),
      durationSeconds,
      concepts: buildConceptResults(responses),
      difficulties: buildDifficultyResults(responses),
      responses,
    };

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
