import type { dateTimeType, Id } from 'app-shared';
import type { IEvent } from '../../../events/i-event';

export interface ProfileDeleteLiftedPayload {
  profileId: Id;
  recoveredBy: Id;
  recoveredAt: dateTimeType;
}

export class ProfileDeleteLiftedEvent implements IEvent<ProfileDeleteLiftedPayload> {
  readonly type = 'profile.delete-lifted';
  readonly occurredOn: Date;

  constructor(
    readonly payload: ProfileDeleteLiftedPayload,
    occurredOn: Date = new Date(),
  ) {
    this.occurredOn = occurredOn;
  }
}
