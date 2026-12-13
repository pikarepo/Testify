import type { dateTimeType, Id, Role, reasonType } from 'app-shared';
import type { IEvent } from '../../../events/i-event';

export interface ProfileRoleAssignedPayload {
  profileId: Id;
  role: Role;
  assignedBy: Id;
  reason: reasonType | null;
  assignedAt: dateTimeType;
}

export class ProfileRoleAssignedEvent implements IEvent<ProfileRoleAssignedPayload> {
  readonly type = 'profile.role-assigned';
  readonly occurredOn: Date;

  constructor(
    readonly payload: ProfileRoleAssignedPayload,
    occurredOn: Date = new Date(),
  ) {
    this.occurredOn = occurredOn;
  }
}
