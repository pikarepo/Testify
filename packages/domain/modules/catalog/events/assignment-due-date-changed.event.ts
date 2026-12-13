import type { dateTimeType, Id } from 'app-shared';
import type { IEvent } from '../../../events/i-event';

export interface AssignmentDueDateChangedPayload {
  assignmentId: Id;
  actorId: Id;
  previousDueAt: dateTimeType | null;
  dueAt: dateTimeType | null;
  changedAt: dateTimeType;
}

/** Raised once when a teacher moves or clears the deadline. */
export class AssignmentDueDateChangedEvent implements IEvent<AssignmentDueDateChangedPayload> {
  readonly type = 'catalog.assignment.due-date-changed';
  readonly occurredOn: Date;

  constructor(
    readonly payload: AssignmentDueDateChangedPayload,
    occurredOn: Date = new Date(),
  ) {
    this.occurredOn = occurredOn;
  }
}
