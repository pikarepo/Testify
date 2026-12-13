import { validateFutureDate, validatePositiveNumber } from 'app-shared';
import { BadRequestError } from '../errors/app-error';
import { DateVO } from './date.vo';

const DAY_MS = 24 * 60 * 60 * 1000;

export class ExpirationDate extends DateVO {
  private constructor(value: Date, validate = true) {
    super(value);
    if (validate && !validateFutureDate(this.value)) {
      throw new BadRequestError('Expiration date must be in the future.');
    }
  }

  static create(value: Date): ExpirationDate {
    return new ExpirationDate(value);
  }

  static rehydrate(value: Date): ExpirationDate {
    return new ExpirationDate(value, false);
  }

  static fromDays(days: number): ExpirationDate {
    if (!validatePositiveNumber(days)) {
      throw new BadRequestError('Expiration days must be a positive number.');
    }
    return new ExpirationDate(new Date(Date.now() + days * DAY_MS));
  }
}
