import { positiveQuantitySchema, validateMinMax } from 'app-shared';
import { BadRequestError } from '../errors/app-error';
import { NumberVO } from './number.vo';

export class Quantity extends NumberVO {
  constructor(value: number) {
    super(value);
    if (!positiveQuantitySchema.safeParse(value).success) {
      // Keep the two old messages: fractional values are a shape error,
      // negative whole values are a range error. validateMinMax decides.
      if (validateMinMax(0, value)) {
        throw new BadRequestError('Quantity must be a whole number.');
      }
      throw new BadRequestError('Quantity cannot be negative.');
    }
  }

  static create(quantity: number): Quantity {
    return new Quantity(quantity);
  }

  static rehydrate(quantity: number): Quantity {
    return new Quantity(quantity);
  }

  static zero(): Quantity {
    return new Quantity(0);
  }

  increase(amount: number): Quantity {
    return new Quantity(this.value + amount);
  }

  decrease(amount: number): Quantity {
    if (!validateMinMax(0, amount)) throw new BadRequestError('Amount cannot be negative.');
    if (amount > this.value) throw new BadRequestError('Insufficient quantity.');
    return new Quantity(this.value - amount);
  }
}
