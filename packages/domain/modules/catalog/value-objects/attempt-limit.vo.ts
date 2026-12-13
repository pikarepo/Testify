import { coerceIntSchema, validateMinMax } from 'app-shared';
import { BadRequestError } from '../../../errors/app-error';
import { NumberVO } from '../../../value-objects/number.vo';

export const MIN_QUIZ_ATTEMPTS = 1;
export const MAX_QUIZ_ATTEMPTS = 50;

/** How many graded tries a teacher allows for one quiz. */
export class AttemptLimit extends NumberVO {
  private constructor(value: number) {
    super(value);
  }

  static create(value: number): AttemptLimit {
    const isWhole =
      validateMinMax(value, value) &&
      coerceIntSchema.safeParse(value).success &&
      coerceIntSchema.parse(value) === value;
    if (!isWhole) {
      throw new BadRequestError('An attempt limit must be a whole number.');
    }
    if (!validateMinMax(MIN_QUIZ_ATTEMPTS, value) || !validateMinMax(value, MAX_QUIZ_ATTEMPTS)) {
      throw new BadRequestError(
        `An attempt limit must be from ${MIN_QUIZ_ATTEMPTS} to ${MAX_QUIZ_ATTEMPTS}.`,
      );
    }
    return new AttemptLimit(value);
  }

  /** Stored limits skip the range check. */
  static rehydrate(value: number): AttemptLimit {
    return new AttemptLimit(value);
  }
}
