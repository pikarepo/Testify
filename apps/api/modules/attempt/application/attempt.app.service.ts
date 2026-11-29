import {
  Attempt,
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  selectQuestions,
  type AttemptGrade,
  type AttemptState,
  type AttemptSummary,
  type ExamPolicy,
  type GradedResponse,
  type IAttemptRepository,
  type IQuestionRepository,
  type ProfileSnapshot,
  type QuestionSnapshot,
  type SubmittedAnswer,
} from 'app-domain';
import type { SaveProgressDTO, StartAttemptDTO, SubmitAttemptDTO } from 'app-shared';
import { examPolicy } from '../../../lib/exam-policy';
import type { CatalogAppService } from '../../catalog/application/catalog.app.service';
import type { QuizAppService } from '../../quiz/application/quiz.app.service';

export interface StartedAttempt {
  id: string;
  startedAt: string;
  expiresAt: string;
  questionCount: number;
  remainingAttempts: number;
  draftAnswers: SubmittedAnswer[];
  questions: Array<Omit<QuestionSnapshot, 'correctOption'>>;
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
    studentId: string,
    dto: StartAttemptDTO,
    profile?: ProfileSnapshot,
  ): Promise<StartedAttempt> {
    if (profile?.role === 'student' && !profile.classId) {
      throw new BadRequestError(
        'Select your class before starting a graded test. You can do this once after signing in.',
      );
    }

    const [active, usedAttempts] = await Promise.all([
      this.attempts.findActiveByStudent(studentId),
      this.countUsedAttempts(studentId),
    ]);
    if (active) {
      throw new ConflictError(
        'You already have an attempt in progress. Resume it before starting another.',
      );
    }

    if (usedAttempts >= this.policy.maxAttempts) {
      throw new ConflictError(
        `You have used all ${this.policy.maxAttempts} graded attempts. Ask your instructor for an extension.`,
      );
    }

    let scope: StartAttemptDTO = dto;
    if (dto.assignmentId) {
      if (!this.catalog) throw new BadRequestError('Quiz assignments are not available.');
      if (!profile) throw new ForbiddenError('Sign in to take an assigned quiz.');
      const assignment = await this.catalog.getAssignable(dto.assignmentId, profile, dto.midtermId);
      scope = {
        ...dto,
        questionCount: assignment.questionCount,
        subjectId: assignment.subjectId,
        chapterId: assignment.chapterId ?? undefined,
        topicIds: assignment.topicIds.length > 0 ? assignment.topicIds : undefined,
        categoryIds: undefined,
        midtermId: assignment.midtermId ?? undefined,
      };
    }

    let selected: QuestionSnapshot[];
    if (this.quiz) {
      const pool = await this.quiz.getPractice(
        {
          count: scope.questionCount,
          categories: scope.categoryIds?.join(','),
          subjectId: scope.subjectId,
          chapterId: scope.chapterId,
          topicIds: scope.topicIds?.join(','),
          midtermId: scope.midtermId,
        },
        profile,
      );
      if (pool.questions.length === 0) {
        throw new BadRequestError(
          'No questions are available for this subject, chapter or topic yet.',
        );
      }
      selected = pool.questions;
    } else {
      const categories = await this.questions.listCategories();
      const bank = await this.questions.listQuestions();
      if (bank.length === 0) {
        throw new BadRequestError('The question bank is empty.');
      }
      selected = selectQuestions({
        count: dto.questionCount,
        categories,
        questions: bank,
        categoryIds: dto.categoryIds,
      });
    }

    const now = new Date();
    // Graded tests allow 1 minute per question.
    const durationMinutes = selected.length;
    const expiresAt = new Date(now.getTime() + durationMinutes * 60_000);
    const attempt = Attempt.start({
      id: crypto.randomUUID(),
      studentId,
      startedAt: now,
      expiresAt,
      questions: selected.map((question) => ({
        questionId: question.id,
        categoryId: question.categoryId,
        subjectId: question.subjectId,
        chapterId: question.chapterId,
        topicId: question.topicId,
        concept: question.concept,
        difficulty: question.difficulty,
        type: question.type,
        prompt: question.prompt,
        options: [...question.options],
        correctOption: question.correctOption,
        imageUrl: question.imageUrl,
        attachmentUrl: question.attachmentUrl,
        attachmentTitle: question.attachmentTitle,
      })),
    });

    await this.attempts.create(attempt.snapshot);

    return this.present(attempt.snapshot, this.policy.maxAttempts - usedAttempts - 1);
  }

  /** Returns the live attempt so the client can resume after a refresh/crash. */
  async getActive(studentId: string): Promise<StartedAttempt | null> {
    const active = await this.attempts.findActiveByStudent(studentId);
    if (!active) return null;
    const usedAttempts = await this.countUsedAttempts(studentId);
    return this.present(active, Math.max(0, this.policy.maxAttempts - usedAttempts));
  }

  async saveProgress(
    studentId: string,
    attemptId: string,
    dto: SaveProgressDTO,
  ): Promise<{ savedAt: string; answeredCount: number }> {
    const state = await this.attempts.findById(attemptId);
    if (!state) throw new NotFoundError('Attempt not found.');
    if (state.studentId !== studentId) {
      throw new ForbiddenError('You can only save your own attempt.');
    }

    if (state.voidedAt) throw new ConflictError('This attempt has been voided.');
    this.assertWithinTime(state);

    const attempt = Attempt.restore(state);
    const saved = attempt.saveDraft(dto.answers);
    const savedAt = new Date();
    await this.attempts.saveProgress({
      attemptId,
      studentId,
      answers: saved,
      savedAt,
    });

    return {
      savedAt: savedAt.toISOString(),
      answeredCount: saved.filter((answer) => answer.selectedOption !== null).length,
    };
  }

  /** Quit a live attempt. The attempt stays in history as voided, not graded. */
  async abandon(studentId: string, attemptId: string): Promise<AttemptSummary> {
    const attempt = await this.attempts.findSummary(attemptId);
    if (!attempt) throw new NotFoundError('Attempt not found.');
    if (attempt.studentId !== studentId) {
      throw new ForbiddenError('You can only abandon your own attempt.');
    }
    if (attempt.voidedAt) throw new ConflictError('This attempt is already voided.');
    if (attempt.status !== 'in_progress') {
      throw new ConflictError('Only an in-progress attempt can be abandoned.');
    }

    const updated = await this.attempts.markVoided({
      attemptId,
      voidedAt: new Date(),
      reason: 'Abandoned by student',
    });
    if (!updated) {
      throw new ConflictError('The attempt changed while it was being abandoned. Try again.');
    }
    return updated;
  }

  async submit(
    studentId: string,
    attemptId: string,
    dto: SubmitAttemptDTO,
  ): Promise<AttemptGrade & { attemptId: string }> {
    const state = await this.attempts.findById(attemptId);
    if (!state) throw new NotFoundError('Attempt not found.');
    if (state.studentId !== studentId) {
      throw new ForbiddenError('You can only submit your own attempt.');
    }
    this.assertWithinTime(state);

    const attempt = Attempt.restore(state);
    const submittedAt = new Date();
    const grade = attempt.submit(dto.answers, submittedAt);
    await this.attempts.saveSubmission({
      attemptId,
      studentId,
      grade,
      submittedAt,
    });

    return { ...grade, attemptId };
  }

  async listMine(studentId: string): Promise<AttemptSummary[]> {
    return this.attempts.listByStudent(studentId);
  }

  async getMine(
    studentId: string,
    attemptId: string,
  ): Promise<{ attempt: AttemptSummary; responses: GradedResponse[] }> {
    const attempt = await this.attempts.findSummary(attemptId);
    if (!attempt) throw new NotFoundError('Attempt not found.');
    if (attempt.studentId !== studentId) {
      throw new ForbiddenError('You can only view your own attempt.');
    }
    const responses = await this.attempts.findResponses(attemptId);
    return { attempt, responses };
  }

  private async countUsedAttempts(studentId: string): Promise<number> {
    if (this.attempts.countSubmitted) return this.attempts.countSubmitted(studentId);
    const history = await this.attempts.listByStudent(studentId);
    return history.filter((attempt) => attempt.status === 'submitted' && !attempt.voidedAt).length;
  }

  private assertWithinTime(state: AttemptState): void {
    if (!state.expiresAt) return;
    const deadline =
      state.expiresAt.getTime() + this.policy.lateGraceSeconds * 1000;
    if (Date.now() > deadline) {
      throw new ConflictError(
        'The time limit for this attempt has expired. Ask your instructor to extend it.',
      );
    }
  }

  private present(state: AttemptState, remainingAttempts: number): StartedAttempt {
    const expiresAt =
      state.expiresAt ??
      new Date(state.startedAt.getTime() + state.questions.length * 60_000);

    return {
      id: state.id,
      startedAt: state.startedAt.toISOString(),
      expiresAt: expiresAt.toISOString(),
      questionCount: state.questions.length,
      remainingAttempts: Math.max(0, remainingAttempts),
      draftAnswers: state.draftAnswers.map((answer) => ({ ...answer })),
      questions: state.questions.map((question) => ({
        id: question.questionId,
        categoryId: question.categoryId,
        concept: question.concept,
        difficulty: question.difficulty,
        type: question.type ?? 'conceptual',
        prompt: question.prompt,
        options: [...question.options],
      })),
    };
  }
}
