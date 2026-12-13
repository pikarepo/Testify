import type { dateTimeType, Id } from 'app-shared';
import type { AssignmentType } from 'app-shared/literals';
import type { IEvent } from '../../../events/i-event';

export interface AssignmentCreatedPayload {
  assignmentId: Id;
  assignmentType: AssignmentType;
  classId: Id;
  createdBy: Id;
  questionCount: number;
  maxAttempts: number | null;
  dueAt: dateTimeType | null;
  createdAt: dateTimeType;
}

/** Raised once when a teacher creates a quiz or a file assignment. */
export class AssignmentCreatedEvent implements IEvent<AssignmentCreatedPayload> {
  readonly type = 'catalog.assignment.created';
  readonly occurredOn: Date;

  constructor(
    readonly payload: AssignmentCreatedPayload,
    occurredOn: Date = new Date(),
  ) {
    this.occurredOn = occurredOn;
  }
}
