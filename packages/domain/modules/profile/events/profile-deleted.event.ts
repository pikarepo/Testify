import type { dateTimeType, Id, reasonType } from 'app-shared';
import type { IEvent } from '../../../events/i-event';

export interface ProfileDeletedPayload {
  profileId: Id;
  deletedBy: Id;
  reason: reasonType | null;
  deletedAt: dateTimeType;
}

export class ProfileDeletedEvent implements IEvent<ProfileDeletedPayload> {
  readonly type = 'profile.deleted';
  readonly occurredOn: Date;

  constructor(
    readonly payload: ProfileDeletedPayload,
    occurredOn: Date = new Date(),
  ) {
    this.occurredOn = occurredOn;
  }
}
