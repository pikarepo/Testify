import type { dateTimeType, Id } from 'app-shared';
import type { IEvent } from '../../../events/i-event';

export interface AssignmentDeactivatedPayload {
  assignmentId: Id;
  actorId: Id;
  deactivatedAt: dateTimeType;
}

/** Raised once when a teacher closes an assignment. */
export class AssignmentDeactivatedEvent implements IEvent<AssignmentDeactivatedPayload> {
  readonly type = 'catalog.assignment.deactivated';
  readonly occurredOn: Date;

  constructor(
    readonly payload: AssignmentDeactivatedPayload,
    occurredOn: Date = new Date(),
  ) {
    this.occurredOn = occurredOn;
  }
}
