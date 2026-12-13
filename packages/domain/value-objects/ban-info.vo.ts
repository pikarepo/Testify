import type { Id, reasonType } from 'app-shared';
import {
  dateSchema,
  positiveQuantitySchema,
  validateDateRange,
  validateFutureDate,
  validatePositiveNumber,
} from 'app-shared';
import { BadRequestError } from '../errors/app-error';
import { ActionInfoVO } from './action-info.vo';

const DAY_MS = 24 * 60 * 60 * 1000;

export class BanInfoVO {
  private constructor(
    readonly action: ActionInfoVO,
    readonly until: Date | null,
  ) {}

  static create(
    bannedBy: Id,
    until: Date,
    reason?: reasonType | null,
    from: Date = new Date(),
  ): BanInfoVO {
    if (!dateSchema.safeParse(until).success) {
      throw new BadRequestError('A ban needs a valid end date.');
    }
    if (!validateDateRange(from, until)) {
      throw new BadRequestError('The ban end date must be after the start date.');
    }
    return new BanInfoVO(ActionInfoVO.create(bannedBy, reason, from), new Date(until));
  }

  static none(): BanInfoVO {
    return new BanInfoVO(ActionInfoVO.none(), null);
  }

  static rehydrate(
    bannedBy: Id | null,
    bannedFrom: Date | null,
    bannedUntil: Date | null,
    reason: reasonType | null,
  ): BanInfoVO {
    return new BanInfoVO(
      ActionInfoVO.rehydrate(bannedBy, bannedFrom, reason),
      bannedUntil ? new Date(bannedUntil) : null,
    );
  }

  get isBan(): boolean {
    return this.until !== null && validateFutureDate(this.until);
  }

  get bannedBy(): Id | null {
    return this.action.actorId;
  }

  get bannedFrom(): Date | null {
    return this.action.occurredAt;
  }

  get reason(): reasonType | null {
    return this.action.reason;
  }

  /** Whole days left, or 0 when the ban is over. */
  get remainingDays(): number {
    if (!this.until) return 0;
    const left = this.until.getTime() - Date.now();
    return left <= 0 ? 0 : Math.ceil(left / DAY_MS);
  }

  extend(days: number): BanInfoVO {
    if (!validatePositiveNumber(days) || !positiveQuantitySchema.safeParse(days).success) {
      throw new BadRequestError('Days must be a positive whole number.');
    }
    if (!this.isBan || !this.until) {
      throw new BadRequestError('This account is not banned.');
    }
    return new BanInfoVO(this.action, new Date(this.until.getTime() + days * DAY_MS));
  }

  shorten(days: number): BanInfoVO {
    if (!validatePositiveNumber(days) || !positiveQuantitySchema.safeParse(days).success) {
      throw new BadRequestError('Days must be a positive whole number.');
    }
    if (!this.isBan || !this.until) {
      throw new BadRequestError('This account is not banned.');
    }
    const shortened = this.until.getTime() - days * DAY_MS;
    if (!validateFutureDate(new Date(shortened))) {
      throw new BadRequestError('The shortened ban would already be over.');
    }
    return new BanInfoVO(this.action, new Date(shortened));
  }
}
