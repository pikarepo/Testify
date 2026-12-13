import type { dateTimeType, Id } from 'app-shared';
import type { IEvent } from '../../../events/i-event';

export interface AttemptDraftSavedPayload {
  attemptId: Id;
  studentId: Id;
  answerCount: number;
  savedAt: dateTimeType;
}

export class AttemptDraftSavedEvent implements IEvent<AttemptDraftSavedPayload> {
  readonly type = 'quiz.attempt.draft-saved';
  readonly occurredOn: Date;

  constructor(
    readonly payload: AttemptDraftSavedPayload,
    occurredOn: Date = new Date(),
  ) {
    this.occurredOn = occurredOn;
  }
}
