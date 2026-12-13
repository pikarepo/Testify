import type { dateTimeType, Id } from 'app-shared';
import type { IEvent } from '../../../events/i-event';

export interface ProfileBanLiftedPayload {
  profileId: Id;
  liftedBy: Id;
  liftedAt: dateTimeType;
}

export class ProfileBanLiftedEvent implements IEvent<ProfileBanLiftedPayload> {
  readonly type = 'profile.ban-lifted';
  readonly occurredOn: Date;

  constructor(
    readonly payload: ProfileBanLiftedPayload,
    occurredOn: Date = new Date(),
  ) {
    this.occurredOn = occurredOn;
  }
}
