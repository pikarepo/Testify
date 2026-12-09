import type {
  AttemptState,
  AttemptSummary,
  GradedResponse,
  IAttemptRepository,
  SubmittedAnswer,
} from 'app-domain';
import type { AttemptSubmission } from '../../application/ports/AttemptSubmission';
import { AttemptQueryRepository } from './attempt-query.repository';
import { AttemptReviewRepository } from './attempt-review.repository';
import type { MarkVoidedInput, SaveProgressInput } from './attempt-types';
import { AttemptWriteRepository } from './attempt-write.repository';

export { serializeDraftAnswers } from './attempt-mappers';

/**
 * Composes the read and write repositories so the application keeps a single
 * `IAttemptRepository` dependency. Guard extras (draft compare-and-set) stay on
 * the write side and are not part of the domain port.
 */
export class AttemptRepository implements IAttemptRepository, AttemptSubmission {
  constructor(
    private readonly reads = new AttemptQueryRepository(),
    private readonly writes = new AttemptWriteRepository(),
    private readonly reviews = new AttemptReviewRepository(),
  ) {}

  create(state: AttemptState): Promise<void> {
    return this.writes.create(state);
  }

  findById(id: string): Promise<AttemptState | null> {
    return this.reads.findById(id);
  }

  findActiveByStudent(studentId: string): Promise<AttemptState | null> {
    return this.reads.findActiveByStudent(studentId);
  }

  saveProgress(input: SaveProgressInput & { answers: SubmittedAnswer[] }): Promise<void> {
    return this.writes.saveProgress(input);
  }

  extend(input: {
    attemptId: string;
    expiresAt: Date;
    extendedSeconds: number;
  }): Promise<AttemptSummary | null> {
    return this.writes.extend(input);
  }

  markVoided(input: MarkVoidedInput): Promise<AttemptSummary | null> {
    return this.writes.markVoided(input);
  }

  findSummary(id: string): Promise<AttemptSummary | null> {
    return this.reads.findSummary(id);
  }

  findResponses(attemptId: string): Promise<GradedResponse[]> {
    return this.reads.findResponses(attemptId);
  }

  updateResponseReview(input: {
    attemptId: string;
    questionId: string;
    awardedMarks: number;
    feedback: string | null;
  }): Promise<GradedResponse | null> {
    return this.reviews.updateResponseReview(input);
  }

  updateReviewSummary(
    input: Parameters<NonNullable<IAttemptRepository['updateReviewSummary']>>[0],
  ): Promise<AttemptSummary | null> {
    return this.reviews.updateReviewSummary(input);
  }

  saveSubmission(input: {
    attemptId: string;
    studentId: string;
    grade: Parameters<AttemptSubmission['submit']>[0]['grade'];
    submittedAt: Date;
    subjectId?: string | null;
    midtermId?: string | null;
  }): Promise<void> {
    return this.writes.saveSubmission(input);
  }

  submit(input: Parameters<AttemptSubmission['submit']>[0]): Promise<void> {
    return this.writes.submit(input);
  }

  listByStudent(studentId: string): Promise<AttemptSummary[]> {
    return this.reads.listByStudent(studentId);
  }

  listAll(): Promise<AttemptSummary[]> {
    return this.reads.listAll();
  }

  countSubmitted(studentId: string): Promise<number> {
    return this.reads.countSubmitted(studentId);
  }
}
