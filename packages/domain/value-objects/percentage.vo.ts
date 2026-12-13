import { percentageSchema } from 'app-shared';
import { BadRequestError } from '../errors/app-error';
import { NumberVO } from './number.vo';

export class Percentage extends NumberVO {
  constructor(value: number) {
    super(value);
    if (!percentageSchema.safeParse(value).success) {
      throw new BadRequestError('Percentage must be between 0 and 100.');
    }
  }

  static create(value: number): Percentage {
    return new Percentage(value);
  }

  static rehydrate(value: number): Percentage {
    return new Percentage(value);
  }

  /** The share of an amount, e.g. 30% of 200 is 60. */
  apply(amount: number): number {
    return amount * (this.value / 100);
  }

  /** The complement, e.g. 30 becomes 70. */
  get remainder(): Percentage {
    return new Percentage(100 - this.value);
  }
}
