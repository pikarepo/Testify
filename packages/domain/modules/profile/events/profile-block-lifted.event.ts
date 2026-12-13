import type { dateTimeType, Id } from 'app-shared';
import type { IEvent } from '../../../events/i-event';

export interface ProfileBlockLiftedPayload {
  profileId: Id;
  liftedBy: Id;
  liftedAt: dateTimeType;
}

export class ProfileBlockLiftedEvent implements IEvent<ProfileBlockLiftedPayload> {
  readonly type = 'profile.block-lifted';
  readonly occurredOn: Date;

  constructor(
    readonly payload: ProfileBlockLiftedPayload,
    occurredOn: Date = new Date(),
  ) {
    this.occurredOn = occurredOn;
  }
}
