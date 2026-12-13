import type { dateTimeType, Id, reasonType } from 'app-shared';
import type { IEvent } from '../../../events/i-event';

export interface ProfileBannedPayload {
  profileId: Id;
  bannedBy: Id;
  bannedUntil: dateTimeType;
  reason: reasonType | null;
  bannedAt: dateTimeType;
}

export class ProfileBannedEvent implements IEvent<ProfileBannedPayload> {
  readonly type = 'profile.banned';
  readonly occurredOn: Date;

  constructor(
    readonly payload: ProfileBannedPayload,
    occurredOn: Date = new Date(),
  ) {
    this.occurredOn = occurredOn;
  }
}
