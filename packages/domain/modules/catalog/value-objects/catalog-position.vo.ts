import { positionSchema, validateMinMax } from 'app-shared';
import { BadRequestError } from '../../../errors/app-error';
import { NumberVO } from '../../../value-objects/number.vo';

/** Display order of a chapter or topic. 0 is first. */
export class CatalogPosition extends NumberVO {
  private constructor(value: number) {
    super(value);
  }

  static create(value: number): CatalogPosition {
    if (!positionSchema.safeParse(value).success) {
      if (!validateMinMax(0, value)) {
        throw new BadRequestError('A position cannot be negative.');
      }
      throw new BadRequestError('A position must be a whole number.');
    }
    return new CatalogPosition(value);
  }

  /** Stored positions skip the checks. */
  static rehydrate(value: number): CatalogPosition {
    return new CatalogPosition(value);
  }
}
