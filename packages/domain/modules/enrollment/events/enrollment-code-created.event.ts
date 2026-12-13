import type { dateTimeType, Id } from 'app-shared';
import type { IEvent } from '../../../events/i-event';

export interface EnrollmentCodeCreatedPayload {
  codeId: Id;
  classId: Id;
  createdBy: Id;
  maxUses: number | null;
  expiresAt: dateTimeType | null;
  createdAt: dateTimeType;
}

/** Raised once when an admin creates a class enrollment code. */
export class EnrollmentCodeCreatedEvent implements IEvent<EnrollmentCodeCreatedPayload> {
  readonly type = 'enrollment.code.created';
  readonly occurredOn: Date;

  constructor(
    readonly payload: EnrollmentCodeCreatedPayload,
    occurredOn: Date = new Date(),
  ) {
    this.occurredOn = occurredOn;
  }
}
