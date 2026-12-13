import type { dateTimeType, Id, titleType } from 'app-shared';
import type { IEvent } from '../../../events/i-event';

export interface TopicRemovedPayload {
  chapterId: Id;
  topicId: Id;
  title: titleType;
  removedAt: dateTimeType;
}

/** Raised once when a topic leaves a chapter. */
export class TopicRemovedEvent implements IEvent<TopicRemovedPayload> {
  readonly type = 'catalog.topic.removed';
  readonly occurredOn: Date;

  constructor(
    readonly payload: TopicRemovedPayload,
    occurredOn: Date = new Date(),
  ) {
    this.occurredOn = occurredOn;
  }
}
