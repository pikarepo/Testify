import type {
  AttemptGrade,
  AttemptState,
  AttemptSummary,
  ExamPolicy,
  GradedResponse,
  IAttemptRepository,
  IQuestionRepository,
  ProfileSnapshot,
  QuestionSnapshot,
  QuestionType,
  SubmittedAnswer,
} from 'app-domain';
import {
  Attempt,
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  normalizeQuestionKind,
  normalizeQuestionType,
  selectQuestions,
} from 'app-domain';
import type {
  Id,
  saveProgressType,
  startAttemptType,
  submitAttemptType,
  submittedAnswerType,
} from 'app-shared';
import { examPolicy, gradedTestDurationMinutes } from '../../../lib/exam-policy';
import type { CatalogAppService } from '../../catalog/application/catalog.app.service';
import type { QuizAppService } from '../../quiz/application/quiz.app.service';

/** An answer snapshot shown to the student. Never carries grading evidence. */
interface StartedAnswer {
  questionId: Id;
  selectedOption: number | null;
  timeSpentSeconds: number;
  answerText?: string | null;
}

/** Deliberately omits grading keys from live attempts. */
interface StartedQuestion {
  id: Id;
  categoryId: Id;
  concept: string;
  difficulty: QuestionSnapshot['difficulty'];
  type: NonNullable<QuestionSnapshot['type']>;
  questionKind: QuestionSnapshot['questionKind'];
  prompt: string;
  options: string[];
  imageUrl?: string | null;
  attachmentUrl?: string | null;
  attachmentTitle?: string | null;
}

export interface StartedAttempt {
  id: Id;
  startedAt: string;
  expiresAt: string;
  questionCount: number;
  remainingAttempts: number;
  draftAnswers: StartedAnswer[];
  currentIndex: number;
  questions: StartedQuestion[];
}

/** Attribution stored on the attempt row but not part of the domain aggregate. */
interface AttemptScopeMeta {
  subjectId?: Id | null;
  chapterId?: Id | null;
  midtermId?: Id | null;
  assignmentId?: Id | null;
}

type StoredAttemptState = AttemptState & AttemptScopeMeta;

/** Extra guard fields accepted by the concrete repository but not the domain port. */
interface ProgressSaveInput {
  attemptId: Id;
  studentId: Id;
  answers: SubmittedAnswer[];
  savedAt: Date;
  /** Saved question position, already clamped to the attempt's questions. */
  currentIndex?: number;
  /** Draft snapshot the caller based this save on (compare-and-set). */
  expectedAnswers?: SubmittedAnswer[];
  /** Client's last successful save time, when it sends an etag. */
  expectedSavedAt?: Date;
}

type SaveSubmissionInput = Parameters<IAttemptRepository['saveSubmission']>[0] & {
  subjectId?: Id | null;
  midtermId?: Id | null;
};

interface ConditionalVoidInput {
  attemptId: Id;
  voidedAt: Date;
  reason: string | null;
  /** Abandon/expiry must never void an attempt that has already been graded. */
  onlyInProgress?: boolean;
}

/** Resolved scope for a new attempt, plus the trusted midterm id (if any). */
interface ResolvedAttemptScope {
  scope: startAttemptType;
  trustedMidtermId: Id | undefined;
  /** Teacher-set attempt limit for a quiz start; null = global policy applies. */
  quizMaxAttempts: number | null;
  assignmentId: Id | null;
}

function clampCurrentIndex(currentIndex: number | undefined, questionCount: number): number {
  if (currentIndex === undefined) return 0;
  return Math.max(0, Math.min(currentIndex, Math.max(0, questionCount - 1)));
}

/** `quizId` is the same id under the quiz name; either spelling may be sent. */
function requestedAssignmentId(dto: startAttemptType): string | undefined {
  const withAlias = dto as startAttemptType & { quizId?: Id };
  return dto.assignmentId ?? withAlias.quizId;
}

/**
 * Assignment rows may expose the style filter as `types` or `question_types`;
 * absent, null and empty values all mean "every style". Legacy spellings are
 * normalised through the same domain helper used by the practice selector.
 */
function assignmentQuestionTypes(assignment: unknown): QuestionType[] | undefined {
  if (!assignment || typeof assignment !== 'object') return undefined;
  const row = assignment as Record<string, unknown>;
  const raw = row.types ?? row.question_types;
  if (!Array.isArray(raw)) return undefined;
  const types = [
    ...new Set(
      raw
        .filter((value): value is string => typeof value === 'string')
        .map((value) => normalizeQuestionType(value)),
    ),
  ];
  return types.length > 0 ? types : undefined;
}

/** The shared DTO makes `selectedOption` optional for written answers. */
function toDomainAnswers(answers: submittedAnswerType[]): SubmittedAnswer[] {
  return answers.map((answer) => ({
    questionId: answer.questionId,
    selectedOption: answer.selectedOption ?? null,
    timeSpentSeconds: answer.timeSpentSeconds,
    answerText: answer.answerText === undefined ? undefined : answer.answerText,
  }));
}

export class AttemptAppService {
  constructor(
    private readonly questions: IQuestionRepository,
    private readonly attempts: IAttemptRepository,
    private readonly policy: ExamPolicy = examPolicy,
    private readonly quiz?: QuizAppService,
    private readonly catalog?: CatalogAppService,
  ) {}

  async start(
    studentId: Id,
    dto: startAttemptType,
    profile?: ProfileSnapshot,
  ): Promise<StartedAttempt> {
    if (profile?.role === 'student' && !profile.classId) {
      throw new BadRequestError('Ask an administrator to assign your class.');
    }

    const [activeAttempt, usedAttempts] = await Promise.all([
      this.attempts.findActiveByStudent(studentId),
      this.countUsedAttempts(studentId),
    ]);

    // An attempt past the grace deadline can no longer be submitted. Leave it in
    // history as voided so it stops occupying the single active-attempt slot.
    let active = activeAttempt;
    if (active && (await this.clearExpiredActive(active))) {
      active = null;
    }
    if (active) {
      throw new ConflictError(
        'You already have an attempt in progress. Resume it before starting another.',
      );
    }

    const normalizedDto: startAttemptType = {
      ...dto,
      assignmentId: requestedAssignmentId(dto),
    };
    const { scope, trustedMidtermId, quizMaxAttempts, assignmentId } = await this.resolveStartScope(
      normalizedDto,
      profile,
    );

    if (quizMaxAttempts != null) {
      if (!assignmentId) {
        throw new BadRequestError('The quiz assignment could not be resolved.');
      }
      const usedForQuiz = await this.countQuizAttempts(studentId, assignmentId);
      if (usedForQuiz >= quizMaxAttempts) {
        throw new ConflictError(`You have used all ${quizMaxAttempts} attempts for this quiz.`);
      }
    } else if (usedAttempts >= this.policy.maxAttempts) {
      throw new ConflictError(
        `You have used all ${this.policy.maxAttempts} graded attempts. Ask your instructor for an extension.`,
      );
    }
    const selectedQuestions = await this.selectStartQuestions(scope, profile, trustedMidtermId);

    const now = new Date();
    const expiresAt = new Date(
      now.getTime() + this.gradedDurationMinutes(selectedQuestions.length) * 60_000,
    );
    const attempt = Attempt.start({
      id: crypto.randomUUID(),
      studentId,
      startedAt: now,
      expiresAt,
      questions: selectedQuestions.map((question) => this.toAttemptQuestion(question)),
    });

    const snapshot = this.buildStoredAttempt(
      attempt.snapshot,
      selectedQuestions,
      scope,
      normalizedDto,
    );
    await this.attempts.create(snapshot);

    let remaining = this.policy.maxAttempts - usedAttempts - 1;
    if (quizMaxAttempts != null && assignmentId) {
      const usedForQuiz = await this.countQuizAttempts(studentId, assignmentId);
      remaining = quizMaxAttempts - usedForQuiz - 1;
    }
    return this.present(snapshot, remaining);
  }

  /** Returns the live attempt so the client can resume after a refresh/crash. */
  async getActive(studentId: Id): Promise<StartedAttempt | null> {
    const active = await this.attempts.findActiveByStudent(studentId);
    if (!active) return null;
    if (await this.clearExpiredActive(active)) return null;
    const usedAttempts = await this.countUsedAttempts(studentId);
    // Exclude the live attempt itself, matching start()'s remaining count.
    const assignmentId = (active as StoredAttemptState).assignmentId ?? null;
    const finder = (
      this.catalog as
        | (CatalogAppService & {
            findAssignment?: (id: Id) => Promise<{ maxAttempts: number | null } | null>;
          })
        | undefined
    )?.findAssignment;
    if (assignmentId && finder) {
      const quizAssignment = await finder.call(this.catalog, assignmentId);
      if (quizAssignment?.maxAttempts != null) {
        const usedForQuiz = await this.countQuizAttempts(studentId, assignmentId);
        return this.present(active, quizAssignment.maxAttempts - usedForQuiz - 1);
      }
    }
    return this.present(active, this.policy.maxAttempts - usedAttempts - 1);
  }

  async saveProgress(
    studentId: Id,
    attemptId: Id,
    dto: saveProgressType,
  ): Promise<{ savedAt: string; answeredCount: number }> {
    const state = await this.attempts.findById(attemptId);
    if (!state) throw new NotFoundError('Attempt not found.');
    if (state.studentId !== studentId) {
      throw new ForbiddenError('You can only save your own attempt.');
    }

    if (state.voidedAt) throw new ConflictError('This attempt has been voided.');
    this.assertWithinTime(state);

    const attempt = Attempt.restore(state);
    const saved = attempt.saveDraft(toDomainAnswers(dto.answers), new Date(), dto.currentIndex);
    const savedAt = new Date();
    const input: ProgressSaveInput = {
      attemptId,
      studentId,
      answers: saved,
      savedAt,
      currentIndex:
        dto.currentIndex === undefined
          ? undefined
          : clampCurrentIndex(dto.currentIndex, state.questions.length),
      // Guard against a newer autosave landing between findById and this write.
      expectedAnswers: state.draftAnswers,
      expectedSavedAt: this.parseExpectedSavedAt(dto.savedAt),
    };
    await this.attempts.saveProgress(input);

    return {
      savedAt: savedAt.toISOString(),
      answeredCount: saved.filter(
        (answer) => answer.selectedOption !== null || Boolean(answer.answerText?.trim()),
      ).length,
    };
  }

  /** Quit a live attempt. The attempt stays in history as voided, not graded. */
  async abandon(studentId: Id, attemptId: Id): Promise<AttemptSummary> {
    const attempt = await this.attempts.findSummary(attemptId);
    if (!attempt) throw new NotFoundError('Attempt not found.');
    if (attempt.studentId !== studentId) {
      throw new ForbiddenError('You can only abandon your own attempt.');
    }
    if (attempt.voidedAt) throw new ConflictError('This attempt is already voided.');
    if (attempt.status !== 'in_progress') {
      throw new ConflictError('Only an in-progress attempt can be abandoned.');
    }

    const input: ConditionalVoidInput = {
      attemptId,
      voidedAt: new Date(),
      reason: 'Abandoned by student',
      onlyInProgress: true,
    };
    const updated = await this.attempts.markVoided(input);
    if (!updated) {
      throw new ConflictError('The attempt changed while it was being abandoned. Try again.');
    }
    return updated;
  }

  async submit(
    studentId: Id,
    attemptId: Id,
    dto: submitAttemptType,
  ): Promise<AttemptGrade & { attemptId: Id }> {
    const state = await this.attempts.findById(attemptId);
    if (!state) throw new NotFoundError('Attempt not found.');
    if (state.studentId !== studentId) {
      throw new ForbiddenError('You can only submit your own attempt.');
    }
    if (state.voidedAt) {
      throw new ConflictError('This attempt has been voided and can no longer be submitted.');
    }
    this.assertWithinTime(state);

    const attempt = Attempt.restore(state);
    const submittedAt = new Date();
    const grade = attempt.submit(toDomainAnswers(dto.answers), submittedAt);
    const stored = state as StoredAttemptState;
    const input: SaveSubmissionInput = {
      attemptId,
      studentId,
      grade,
      submittedAt,
      subjectId: stored.subjectId ?? state.questions[0]?.subjectId ?? null,
      midtermId: stored.midtermId ?? null,
    };
    await this.attempts.saveSubmission(input);

    return { ...grade, attemptId };
  }

  async listMine(studentId: Id, profile?: ProfileSnapshot): Promise<AttemptSummary[]> {
    const rows = await this.attempts.listByStudent(studentId);
    const currentMidtermId = await this.currentMidtermId(profile);
    // Students only see the period that is current for their class. Admins keep
    // the full history for reporting, and classes without an active period keep
    // the legacy unfiltered view.
    return currentMidtermId
      ? rows.filter((attempt) => attempt.midtermId === currentMidtermId)
      : rows;
  }

  async getMine(
    studentId: Id,
    attemptId: Id,
    profile?: ProfileSnapshot,
  ): Promise<{ attempt: AttemptSummary; responses: GradedResponse[] }> {
    const attempt = await this.attempts.findSummary(attemptId);
    if (!attempt) throw new NotFoundError('Attempt not found.');
    if (attempt.studentId !== studentId) {
      throw new ForbiddenError('You can only view your own attempt.');
    }
    const currentMidtermId = await this.currentMidtermId(profile);
    if (currentMidtermId && attempt.midtermId !== currentMidtermId) {
      throw new NotFoundError('Attempt not found.');
    }
    const responses = await this.attempts.findResponses(attemptId);
    return { attempt, responses };
  }

  // ---------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------

  private async resolveStartScope(
    dto: startAttemptType,
    profile?: ProfileSnapshot,
  ): Promise<ResolvedAttemptScope> {
    let scope: startAttemptType = dto;
    let trustedMidtermId: Id | undefined;
    let quizMaxAttempts: number | null = null;
    let assignmentId: Id | null = null;

    const requestedId = requestedAssignmentId(dto);
    if (requestedId) {
      assignmentId = requestedId;
      if (!this.catalog) throw new BadRequestError('Quiz assignments are not available.');
      if (!profile) throw new ForbiddenError('Sign in to take an assigned quiz.');
      // Never pass a caller-supplied midterm into resolution: the assignment's
      // own midterm is the only authority for its scope. Legacy assignments have
      // no period, so attribute the attempt to the class's current period;
      // otherwise the new current-period history would hide it.
      const assignment = await this.catalog.getAssignable(requestedId, profile, undefined, {
        expectKind: 'quiz',
      });
      quizMaxAttempts =
        assignment.maxAttempts != null && assignment.assignmentType !== 'file_assignment'
          ? assignment.maxAttempts
          : null;
      // The password is write-only on the admin side; the stored hash is the
      // only authority here, so a client can never skip the gate by omitting it.
      await this.catalog.verifyAssignmentPassword(assignment, dto.assignmentPassword ?? undefined);
      const assignmentMidtermId =
        assignment.midtermId ??
        (this.quiz ? await this.quiz.resolveCurrentMidtermId(profile) : undefined);
      trustedMidtermId = assignmentMidtermId;
      // The assignment is authoritative for both scope and question mix; a
      // legacy assignment without a mix falls back to the caller's request.
      scope = {
        ...dto,
        questionCount: assignment.questionCount,
        subjectId: assignment.subjectId,
        chapterId: assignment.chapterId ?? undefined,
        topicIds: assignment.topicIds.length > 0 ? assignment.topicIds : undefined,
        categoryIds: undefined,
        midtermId: assignmentMidtermId,
        questionKinds:
          assignment.questionKinds && assignment.questionKinds.length > 0
            ? assignment.questionKinds
            : dto.questionKinds,
        types: assignmentQuestionTypes(assignment) ?? dto.types,
        difficultyMode: assignment.difficultyMode ?? dto.difficultyMode ?? 'mixed',
      };
    } else if (this.quiz) {
      // Self-started tests use the active midterm of the signed-in class and
      // semester; a caller-supplied midtermId is never trusted.
      scope = { ...scope, midtermId: await this.quiz.resolveCurrentMidtermId(profile) };
      trustedMidtermId = scope.midtermId;
    }

    return { scope, trustedMidtermId, quizMaxAttempts, assignmentId };
  }

  private async selectStartQuestions(
    scope: startAttemptType,
    profile: ProfileSnapshot | undefined,
    trustedMidtermId: Id | undefined,
  ): Promise<QuestionSnapshot[]> {
    // getPractice expects CSV filters, matching the public quiz API.
    const questionKindsCsv = scope.questionKinds?.length
      ? scope.questionKinds.join(',')
      : undefined;
    const typesCsv = scope.types?.length ? scope.types.join(',') : undefined;

    if (this.quiz) {
      const pool = await this.quiz.getPractice(
        {
          count: scope.questionCount,
          categories: scope.categoryIds?.join(','),
          subjectId: scope.subjectId,
          chapterId: scope.chapterId,
          topicIds: scope.topicIds?.join(','),
          midtermId: scope.midtermId,
          questionKinds: questionKindsCsv,
          types: typesCsv,
          difficultyMode: scope.difficultyMode ?? 'mixed',
        },
        profile,
        trustedMidtermId ? { trustedMidtermId } : undefined,
      );
      if (pool.questions.length === 0) {
        throw new BadRequestError(
          'No questions are available for this subject, chapter or topic yet.',
        );
      }
      return pool.questions;
    }

    const hasCatalogScope = Boolean(
      scope.subjectId ||
        scope.chapterId ||
        (scope.topicIds && scope.topicIds.length > 0) ||
        scope.midtermId,
    );
    // The file-backed bank cannot resolve assignment/midterm/subject scope.
    // Refuse to start rather than silently picking from the whole bank.
    if (hasCatalogScope) {
      throw new BadRequestError(
        'This quiz is restricted to a catalog scope that is unavailable. Try again later.',
      );
    }
    const categories = await this.questions.listCategories();
    const bank = await this.questions.listQuestions();
    if (bank.length === 0) {
      throw new BadRequestError('The question bank is empty.');
    }
    return selectQuestions({
      count: scope.questionCount,
      categories,
      questions: bank,
      categoryIds: scope.categoryIds,
      questionKinds: scope.questionKinds,
      types: scope.types,
      difficultyMode: scope.difficultyMode,
    });
  }

  private toAttemptQuestion(question: QuestionSnapshot): AttemptState['questions'][number] {
    return {
      questionId: question.id,
      categoryId: question.categoryId,
      subjectId: question.subjectId,
      chapterId: question.chapterId,
      topicId: question.topicId,
      concept: question.concept,
      difficulty: question.difficulty,
      type: question.type,
      questionKind: normalizeQuestionKind(question.questionKind),
      expectedAnswer: question.expectedAnswer ?? null,
      answerHint: question.answerHint ?? null,
      prompt: question.prompt,
      options: [...question.options],
      // Written questions have no option index; keep a stable non-option value.
      correctOption: question.correctOption ?? -1,
      imageUrl: question.imageUrl,
      attachmentUrl: question.attachmentUrl,
      attachmentTitle: question.attachmentTitle,
    };
  }

  private buildStoredAttempt(
    attemptSnapshot: AttemptState,
    selectedQuestions: QuestionSnapshot[],
    scope: startAttemptType,
    dto: startAttemptType,
  ): StoredAttemptState {
    return {
      ...attemptSnapshot,
      subjectId:
        selectedQuestions.find((question) => question.subjectId)?.subjectId ??
        scope.subjectId ??
        null,
      chapterId: scope.chapterId ?? null,
      midtermId: scope.midtermId ?? null,
      assignmentId: requestedAssignmentId(dto) ?? null,
    };
  }

  /** Returns the live attempt so the client can resume after a refresh/crash. */
  // (getActive defined above)

  // ---------------------------------------------------------------------
  // Private helpers (continued)
  // ---------------------------------------------------------------------

  private async clearExpiredActive(state: AttemptState): Promise<boolean> {
    if (!this.isPastLateGrace(state)) return false;
    if (state.status !== 'in_progress' || state.voidedAt) return true;

    const input: ConditionalVoidInput = {
      attemptId: state.id,
      voidedAt: new Date(),
      reason: 'Expired before submission',
      onlyInProgress: true,
    };
    if (await this.attempts.markVoided(input)) return true;

    // Another request may have voided/submitted it first; that is fine as long
    // as it no longer occupies the active slot.
    const current = await this.attempts.findById(state.id);
    if (!current || current.status !== 'in_progress' || current.voidedAt) return true;
    throw new ConflictError('The attempt changed while it was expiring. Try again.');
  }

  private async countUsedAttempts(studentId: Id): Promise<number> {
    if (this.attempts.countSubmitted) return this.attempts.countSubmitted(studentId);
    const history = await this.attempts.listByStudent(studentId);
    return history.filter((attempt) => attempt.status === 'submitted' && !attempt.voidedAt).length;
  }

  /** Submitted plus voided attempts for one quiz: abandoning cannot bypass the teacher's limit. */
  private async countQuizAttempts(studentId: Id, assignmentId: Id): Promise<number> {
    const counter = (
      this.attempts as IAttemptRepository & {
        countForAssignment?: (studentId: Id, assignmentId: Id) => Promise<number>;
      }
    ).countForAssignment;
    if (counter) return counter.call(this.attempts, studentId, assignmentId);
    if (!this.attempts.listByStudent) return 0;
    const history = await this.attempts.listByStudent(studentId);
    return history.filter(
      (attempt) =>
        attempt.assignmentId === assignmentId &&
        (attempt.status === 'submitted' || Boolean(attempt.voidedAt)),
    ).length;
  }

  private assertWithinTime(state: AttemptState): void {
    if (this.isPastLateGrace(state)) {
      throw new ConflictError(
        'The time limit for this attempt has expired. Ask your instructor to extend it.',
      );
    }
  }

  /** Same deadline used by submit(); once passed, the attempt cannot be graded. */
  private isPastLateGrace(state: AttemptState): boolean {
    if (!state.expiresAt) return false;
    const deadline = state.expiresAt.getTime() + this.policy.lateGraceSeconds * 1000;
    return Date.now() > deadline;
  }

  private parseExpectedSavedAt(savedAt: string | undefined): Date | undefined {
    if (!savedAt) return undefined;
    const parsed = new Date(savedAt);
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestError('savedAt must be an ISO timestamp.');
    }
    return parsed;
  }

  /** One minute per question, derived from the attempt's own question count. */
  private gradedDurationMinutes(questionCount: number): number {
    return gradedTestDurationMinutes(questionCount);
  }

  /** Active period for a student; admins and classless legacy callers are unscoped. */
  private async currentMidtermId(profile?: ProfileSnapshot): Promise<string | undefined> {
    if (!this.quiz || !profile || profile.role === 'admin' || !profile.classId) return undefined;
    return this.quiz.resolveCurrentMidtermId(profile);
  }

  private present(attempt: StoredAttemptState, remainingAttempts: number): StartedAttempt {
    return {
      id: attempt.id,
      startedAt: new Date(attempt.startedAt).toISOString(),
      expiresAt: new Date(attempt.expiresAt as unknown as string | Date).toISOString(),
      questionCount: attempt.questions.length,
      remainingAttempts: Math.max(0, remainingAttempts),
      currentIndex: clampCurrentIndex(attempt.currentIndex, attempt.questions.length),
      draftAnswers: attempt.draftAnswers.map((answer) => ({
        questionId: answer.questionId,
        selectedOption: answer.selectedOption ?? null,
        timeSpentSeconds: answer.timeSpentSeconds,
        answerText: answer.answerText ?? null,
      })),
      questions: attempt.questions.map((question) => ({
        id: question.questionId,
        categoryId: question.categoryId,
        concept: question.concept,
        difficulty: question.difficulty,
        type: question.type as StartedQuestion['type'],
        questionKind: question.questionKind,
        prompt: question.prompt,
        options: [...question.options],
        imageUrl: question.imageUrl ?? null,
        attachmentUrl: question.attachmentUrl ?? null,
        attachmentTitle: question.attachmentTitle ?? null,
      })),
    };
  }
}
