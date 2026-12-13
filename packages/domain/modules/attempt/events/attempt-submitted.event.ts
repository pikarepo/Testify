import type { dateTimeType, Id } from 'app-shared';
import type { IEvent } from '../../../events/i-event';

export interface AttemptSubmittedPayload {
  attemptId: Id;
  studentId: Id;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  pendingReviewCount: number;
  percentage: number;
  submittedAt: dateTimeType;
}

export class AttemptSubmittedEvent implements IEvent<AttemptSubmittedPayload> {
  readonly type = 'quiz.attempt.submitted';
  readonly occurredOn: Date;

  constructor(
    readonly payload: AttemptSubmittedPayload,
    occurredOn: Date = new Date(),
  ) {
    this.occurredOn = occurredOn;
  }
}
