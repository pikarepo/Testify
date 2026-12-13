import type { dateTimeType, Id } from 'app-shared';
import type { IEvent } from '../../../events/i-event';

export interface AttemptStartedPayload {
  attemptId: Id;
  studentId: Id;
  questionCount: number;
  startedAt: dateTimeType;
}

export class AttemptStartedEvent implements IEvent<AttemptStartedPayload> {
  readonly type = 'quiz.attempt.started';
  readonly occurredOn: Date;

  constructor(
    readonly payload: AttemptStartedPayload,
    occurredOn: Date = new Date(),
  ) {
    this.occurredOn = occurredOn;
  }
}
