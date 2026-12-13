import type { dateTimeType, Id } from 'app-shared';
import type { IEvent } from '../../../events/i-event';

export interface AttemptExtendedPayload {
  attemptId: Id;
  studentId: Id;
  previousExpiresAt: dateTimeType | null;
  expiresAt: dateTimeType;
  extendedSeconds: number;
  extendedAt: dateTimeType;
}

export class AttemptExtendedEvent implements IEvent<AttemptExtendedPayload> {
  readonly type = 'quiz.attempt.extended';
  readonly occurredOn: Date;

  constructor(
    readonly payload: AttemptExtendedPayload,
    occurredOn: Date = new Date(),
  ) {
    this.occurredOn = occurredOn;
  }
}
