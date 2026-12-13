import type { dateTimeType, Id } from 'app-shared';
import type { IEvent } from '../../../events/i-event';

export interface ProfileBanShortenedPayload {
  profileId: Id;
  bannedUntil: dateTimeType;
  shortenedBy: Id;
  shortenedAt: dateTimeType;
}

export class ProfileBanShortenedEvent implements IEvent<ProfileBanShortenedPayload> {
  readonly type = 'profile.ban-shortened';
  readonly occurredOn: Date;

  constructor(
    readonly payload: ProfileBanShortenedPayload,
    occurredOn: Date = new Date(),
  ) {
    this.occurredOn = occurredOn;
  }
}
