import { validateMinMax, validatePositiveNumber } from 'app-shared';
import { BadRequestError } from '../errors/app-error';

export abstract class NumberVO {
  constructor(protected readonly _value: number) {
    if (!validateMinMax(_value, _value)) {
      throw new BadRequestError('Value must be a number.');
    }
  }

  get value(): number {
    return this._value;
  }

  equals(other: NumberVO): boolean {
    return this.value === other.value;
  }

  valueOf(): number {
    return this.value;
  }

  toJSON(): number {
    return this.value;
  }

  get isZero(): boolean {
    return this.value === 0;
  }

  get isPositive(): boolean {
    return validatePositiveNumber(this.value);
  }
}
