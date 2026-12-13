import type { dateTimeType, Id } from 'app-shared';
import type { IEvent } from '../../../events/i-event';

export interface ProfileClassroomAssignedPayload {
  profileId: Id;
  classId: Id;
  semesterId: Id;
  assignedAt: dateTimeType;
}

export class ProfileClassroomAssignedEvent implements IEvent<ProfileClassroomAssignedPayload> {
  readonly type = 'profile.classroom-assigned';
  readonly occurredOn: Date;

  constructor(
    readonly payload: ProfileClassroomAssignedPayload,
    occurredOn: Date = new Date(),
  ) {
    this.occurredOn = occurredOn;
  }
}
