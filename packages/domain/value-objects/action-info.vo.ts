import type { dateTimeType, Id, reasonType } from 'app-shared';
import { dateSchema, validateNonEmptyString } from 'app-shared';
import { BadRequestError } from '../errors/app-error';

export class ActionInfoVO {
  private constructor(
    readonly actorId: Id | null,
    readonly occurredAt: Date | null,
    readonly reason: reasonType | null,
  ) {}

  static create(
    actorId: Id,
    reason?: reasonType | null,
    occurredAt: Date = new Date(),
  ): ActionInfoVO {
    if (!validateNonEmptyString(actorId)) {
      throw new BadRequestError('An action needs the id of the person who did it.');
    }
    if (!dateSchema.safeParse(occurredAt).success || Number.isNaN(occurredAt.getTime())) {
      throw new BadRequestError('An action needs a valid date.');
    }
    const cleanReason = validateNonEmptyString(reason) ? reason.trim() : null;
    return new ActionInfoVO(actorId.trim(), new Date(occurredAt), cleanReason);
  }

  static none(): ActionInfoVO {
    return new ActionInfoVO(null, null, null);
  }

  static rehydrate(
    actorId: Id | null,
    occurredAt: Date | null,
    reason: reasonType | null,
  ): ActionInfoVO {
    return new ActionInfoVO(actorId, occurredAt ? new Date(occurredAt) : null, reason);
  }

  get hasHappened(): boolean {
    return this.actorId !== null && this.occurredAt !== null;
  }

  equals(other: ActionInfoVO): boolean {
    const sameActor = this.actorId === other.actorId;
    const sameReason = this.reason === other.reason;
    const thisTime = this.occurredAt?.getTime() ?? null;
    const otherTime = other.occurredAt?.getTime() ?? null;
    const sameTime = thisTime === otherTime;
    return sameActor && sameReason && sameTime;
  }

  toJSON(): { actorId: Id | null; occurredAt: dateTimeType | null; reason: reasonType | null } {
    const occurredAtIso = this.occurredAt?.toISOString() ?? null;
    return {
      actorId: this.actorId,
      occurredAt: occurredAtIso,
      reason: this.reason,
    };
  }
}
