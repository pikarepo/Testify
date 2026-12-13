import type { Id } from 'app-shared';
import type { IEvent } from '../../../events/i-event';

export interface ProfileSignedInPayload {
  profileId: Id;
}

export class ProfileSignedInEvent implements IEvent<ProfileSignedInPayload> {
  readonly type = 'profile.signed-in';
  readonly occurredOn: Date;

  constructor(
    readonly payload: ProfileSignedInPayload,
    occurredOn: Date = new Date(),
  ) {
    this.occurredOn = occurredOn;
  }
}
