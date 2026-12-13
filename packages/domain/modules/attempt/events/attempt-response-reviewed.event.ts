import type { dateTimeType, feedbackType, Id } from 'app-shared';
import type { IEvent } from '../../../events/i-event';

export interface AttemptResponseReviewedPayload {
  attemptId: Id;
  questionId: Id;
  reviewerId: Id;
  awardedMarks: number;
  feedback: feedbackType | null;
  reviewedAt: dateTimeType;
}

export class AttemptResponseReviewedEvent implements IEvent<AttemptResponseReviewedPayload> {
  readonly type = 'quiz.attempt.response-reviewed';
  readonly occurredOn: Date;

  constructor(
    readonly payload: AttemptResponseReviewedPayload,
    occurredOn: Date = new Date(),
  ) {
    this.occurredOn = occurredOn;
  }
}
