import type { dateTimeType, Id, reasonType } from 'app-shared';
import type { IEvent } from '../../../events/i-event';

export interface EnrollmentCodeDeactivatedPayload {
  codeId: Id;
  actorId: Id;
  reason: reasonType | null;
  deactivatedAt: dateTimeType;
}

/** Raised once when an admin turns a code off. */
export class EnrollmentCodeDeactivatedEvent implements IEvent<EnrollmentCodeDeactivatedPayload> {
  readonly type = 'enrollment.code.deactivated';
  readonly occurredOn: Date;

  constructor(
    readonly payload: EnrollmentCodeDeactivatedPayload,
    occurredOn: Date = new Date(),
  ) {
    this.occurredOn = occurredOn;
  }
}
