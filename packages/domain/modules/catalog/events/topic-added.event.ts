import type { dateTimeType, Id, titleType } from 'app-shared';
import type { IEvent } from '../../../events/i-event';

export interface TopicAddedPayload {
  chapterId: Id;
  topicId: Id;
  title: titleType;
  position: number;
  weightPercent: number;
  addedAt: dateTimeType;
}

/** Raised once when a topic joins a chapter. */
export class TopicAddedEvent implements IEvent<TopicAddedPayload> {
  readonly type = 'catalog.topic.added';
  readonly occurredOn: Date;

  constructor(
    readonly payload: TopicAddedPayload,
    occurredOn: Date = new Date(),
  ) {
    this.occurredOn = occurredOn;
  }
}
