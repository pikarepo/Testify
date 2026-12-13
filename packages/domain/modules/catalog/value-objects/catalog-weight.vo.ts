import { percentageSchema, validateMinMax } from 'app-shared';
import { BadRequestError } from '../../../errors/app-error';
import { NumberVO } from '../../../value-objects/number.vo';

export class CatalogWeight extends NumberVO {
  private constructor(value: number) {
    super(value);
  }

  static create(value: number): CatalogWeight {
    if (!validateMinMax(value, value)) {
      throw new BadRequestError('A weight must be a number.');
    }
    if (!percentageSchema.safeParse(value).success) {
      throw new BadRequestError('A weight must be between 0 and 100.');
    }
    return new CatalogWeight(value);
  }

  /** Stored weights skip the range check. */
  static rehydrate(value: number): CatalogWeight {
    return new CatalogWeight(value);
  }

  get isZero(): boolean {
    return this.value === 0;
  }
}
