import { canonicalText, enrollmentCodeSchema, validateStringLength } from 'app-shared';
import { BadRequestError } from '../../../errors/app-error';
import { StringVO } from '../../../value-objects/string.vo';

const MIN_CODE_DIGITS = 6;
const MAX_CODE_LENGTH = 40;

/** Letters, digits and dashes, at least 6 letters or digits, stored uppercase. */
export class EnrollmentCodeVO extends StringVO {
  private constructor(value: string, skipValidation = false) {
    super(value, skipValidation);
  }

  static create(value: string): EnrollmentCodeVO {
    if (!validateStringLength(value, 0, Number.POSITIVE_INFINITY)) {
      throw new BadRequestError('An enrollment code must be text.');
    }
    // Students type spaces; spaces are not part of the code.
    const normalized = canonicalText(value).toUpperCase().replace(/\s+/g, '');
    const lettersAndDigits = normalized.replace(/[^A-Z0-9]/g, '');
    if (!enrollmentCodeSchema.safeParse(normalized).success) {
      if (!validateStringLength(normalized, 0, MAX_CODE_LENGTH)) {
        throw new BadRequestError(
          `An enrollment code must be at most ${MAX_CODE_LENGTH} characters.`,
        );
      }
      if (!validateStringLength(lettersAndDigits, MIN_CODE_DIGITS, MAX_CODE_LENGTH)) {
        throw new BadRequestError(`Use at least ${MIN_CODE_DIGITS} letters or digits in the code.`);
      }
      throw new BadRequestError('Use letters, digits and dashes only.');
    }
    if (!validateStringLength(lettersAndDigits, MIN_CODE_DIGITS, MAX_CODE_LENGTH)) {
      throw new BadRequestError(`Use at least ${MIN_CODE_DIGITS} letters or digits in the code.`);
    }
    return new EnrollmentCodeVO(normalized);
  }

  /** Stored codes skip every check. */
  static rehydrate(value: string): EnrollmentCodeVO {
    return new EnrollmentCodeVO(value, true);
  }
}
