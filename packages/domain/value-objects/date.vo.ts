import { dateSchema, validateDateRange, validateFutureDate, validatePastDate } from 'app-shared';
import { BadRequestError } from '../errors/app-error';

export abstract class DateVO {
  /** `skipValidation` is for `rehydrate`: stored dates are trusted. */
  constructor(
    protected readonly _value: Date,
    skipValidation = false,
  ) {
    if (skipValidation) return;
    if (!dateSchema.safeParse(_value).success || Number.isNaN(_value.getTime())) {
      throw new BadRequestError('Invalid date.');
    }
  }

  get value(): Date {
    return new Date(this._value);
  }

  equals(other: DateVO): boolean {
    return this.value.getTime() === other.value.getTime();
  }

  before(date: Date): boolean {
    return dateSchema.safeParse(date).success && validateDateRange(this._value, date);
  }

  after(date: Date): boolean {
    return dateSchema.safeParse(date).success && validateDateRange(date, this._value);
  }

  get isPast(): boolean {
    return validatePastDate(this._value);
  }

  get isFuture(): boolean {
    return validateFutureDate(this._value);
  }

  get timestamp(): number {
    return this._value.getTime();
  }

  toISOString(): string {
    return this._value.toISOString();
  }

  toJSON(): string {
    return this.toISOString();
  }
}
