import type { dateTimeType, Id, labelType } from 'app-shared';
import type { IEvent } from '../../../events/i-event';

export interface EnrollmentCodeUpdatedPayload {
  codeId: Id;
  actorId: Id;
  label: labelType;
  maxUses: number | null;
  expiresAt: dateTimeType | null;
  isActive: boolean;
  updatedAt: dateTimeType;
}

/** Raised once when an admin changes a code's limits, label, expiry or state. */
export class EnrollmentCodeUpdatedEvent implements IEvent<EnrollmentCodeUpdatedPayload> {
  readonly type = 'enrollment.code.updated';
  readonly occurredOn: Date;

  constructor(
    readonly payload: EnrollmentCodeUpdatedPayload,
    occurredOn: Date = new Date(),
  ) {
    this.occurredOn = occurredOn;
  }
}
