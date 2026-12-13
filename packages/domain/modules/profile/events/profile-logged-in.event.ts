import type { dateTimeType, Id } from 'app-shared';
import type { IEvent } from '../../../events/i-event';

export interface ProfileLoggedInPayload {
  profileId: Id;
  loggedInAt: dateTimeType;
}

export class ProfileLoggedInEvent implements IEvent<ProfileLoggedInPayload> {
  readonly type = 'profile.logged-in';
  readonly occurredOn: Date;

  constructor(
    readonly payload: ProfileLoggedInPayload,
    occurredOn: Date = new Date(),
  ) {
    this.occurredOn = occurredOn;
  }
}
