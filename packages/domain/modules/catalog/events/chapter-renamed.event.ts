import type { dateTimeType, Id, titleType } from 'app-shared';
import type { IEvent } from '../../../events/i-event';

export interface ChapterRenamedPayload {
  chapterId: Id;
  previousTitle: titleType;
  title: titleType;
  renamedAt: dateTimeType;
}

/** Raised once when a chapter gets a new title. */
export class ChapterRenamedEvent implements IEvent<ChapterRenamedPayload> {
  readonly type = 'catalog.chapter.renamed';
  readonly occurredOn: Date;

  constructor(
    readonly payload: ChapterRenamedPayload,
    occurredOn: Date = new Date(),
  ) {
    this.occurredOn = occurredOn;
  }
}
