import type { dateTimeType, Id, reasonType } from 'app-shared';
import type { IEvent } from '../../../events/i-event';

export interface AttemptVoidedPayload {
  attemptId: Id;
  studentId: Id;
  voidedBy: Id | null;
  reason: reasonType | null;
  voidedAt: dateTimeType;
}

export class AttemptVoidedEvent implements IEvent<AttemptVoidedPayload> {
  readonly type = 'quiz.attempt.voided';
  readonly occurredOn: Date;

  constructor(
    readonly payload: AttemptVoidedPayload,
    occurredOn: Date = new Date(),
  ) {
    this.occurredOn = occurredOn;
  }
}
