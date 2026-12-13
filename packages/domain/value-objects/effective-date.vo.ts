import { BadRequestError } from '../errors/app-error';
import { DateVO } from './date.vo';

export class EffectiveDate extends DateVO {
  constructor(value: Date) {
    super(value);
    if (this.isFuture) {
      throw new BadRequestError('Effective date cannot be in the future.');
    }
  }

  static create(value: Date): EffectiveDate {
    return new EffectiveDate(value);
  }

  static rehydrate(value: Date): EffectiveDate {
    return new EffectiveDate(value);
  }

  static today(): EffectiveDate {
    return new EffectiveDate(new Date());
  }
}
