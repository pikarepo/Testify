import type { dateTimeType, Id } from 'app-shared';
import type { IEvent } from '../../../events/i-event';

export interface ProfileBanExtendedPayload {
  profileId: Id;
  bannedUntil: dateTimeType;
  extendedBy: Id;
  extendedAt: dateTimeType;
}

export class ProfileBanExtendedEvent implements IEvent<ProfileBanExtendedPayload> {
  readonly type = 'profile.ban-extended';
  readonly occurredOn: Date;

  constructor(
    readonly payload: ProfileBanExtendedPayload,
    occurredOn: Date = new Date(),
  ) {
    this.occurredOn = occurredOn;
  }
}
