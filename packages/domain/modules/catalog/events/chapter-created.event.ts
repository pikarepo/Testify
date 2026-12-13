import type { dateTimeType, Id, titleType } from 'app-shared';
import type { IEvent } from '../../../events/i-event';

export interface ChapterCreatedPayload {
  chapterId: Id;
  subjectId: Id;
  title: titleType;
  position: number;
  weightPercent: number;
  createdAt: dateTimeType;
}

/** Raised once when a chapter is created. */
export class ChapterCreatedEvent implements IEvent<ChapterCreatedPayload> {
  readonly type = 'catalog.chapter.created';
  readonly occurredOn: Date;

  constructor(
    readonly payload: ChapterCreatedPayload,
    occurredOn: Date = new Date(),
  ) {
    this.occurredOn = occurredOn;
  }
}
