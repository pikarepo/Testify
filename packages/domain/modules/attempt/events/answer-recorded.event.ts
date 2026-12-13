import type { dateTimeType, Id } from 'app-shared';
import type { IEvent } from '../../../events/i-event';

export interface AnswerRecordedPayload {
  attemptId: Id;
  questionId: Id;
  selectedOption: number | null;
  recordedAt: dateTimeType;
}

export class AnswerRecordedEvent implements IEvent<AnswerRecordedPayload> {
  readonly type = 'quiz.answer.recorded';
  readonly occurredOn: Date;

  constructor(
    readonly payload: AnswerRecordedPayload,
    occurredOn: Date = new Date(),
  ) {
    this.occurredOn = occurredOn;
  }
}
