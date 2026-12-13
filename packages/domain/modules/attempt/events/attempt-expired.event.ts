import type { dateTimeType, Id } from 'app-shared';
import type { IEvent } from '../../../events/i-event';

export interface AttemptExpiredPayload {
  attemptId: Id;
  studentId: Id;
  expiresAt: dateTimeType;
  expiredAt: dateTimeType;
}

export class AttemptExpiredEvent implements IEvent<AttemptExpiredPayload> {
  readonly type = 'quiz.attempt.expired';
  readonly occurredOn: Date;

  constructor(
    readonly payload: AttemptExpiredPayload,
    occurredOn: Date = new Date(),
  ) {
    this.occurredOn = occurredOn;
  }
}
