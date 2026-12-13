import type { dateTimeType, Id, reasonType } from 'app-shared';
import type { IEvent } from '../../../events/i-event';

export interface ProfileBlockedPayload {
  profileId: Id;
  blockedBy: Id;
  reason: reasonType | null;
  blockedAt: dateTimeType;
}

export class ProfileBlockedEvent implements IEvent<ProfileBlockedPayload> {
  readonly type = 'profile.blocked';
  readonly occurredOn: Date;

  constructor(
    readonly payload: ProfileBlockedPayload,
    occurredOn: Date = new Date(),
  ) {
    this.occurredOn = occurredOn;
  }
}
