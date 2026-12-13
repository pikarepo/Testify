import type { dateTimeType, Id } from 'app-shared';
import type { IEvent } from '../../../events/i-event';

export interface EnrollmentCodeUsedPayload {
  codeId: Id;
  classId: Id;
  useCount: number;
  maxUses: number | null;
  usedAt: dateTimeType;
}

/** Raised once for each use that the code allows. */
export class EnrollmentCodeUsedEvent implements IEvent<EnrollmentCodeUsedPayload> {
  readonly type = 'enrollment.code.used';
  readonly occurredOn: Date;

  constructor(
    readonly payload: EnrollmentCodeUsedPayload,
    occurredOn: Date = new Date(),
  ) {
    this.occurredOn = occurredOn;
  }
}
