import { validateStringLength } from 'app-shared';
import { BadRequestError } from '../errors/app-error';
import { Identifier } from './identifier.vo';

export class Id extends Identifier<string> {
  // Ids reach SQL, URLs, and signed links, so odd characters are refused.
  private static readonly ALLOWED = /^[A-Za-z0-9_-]{5,64}$/;

  private constructor(value: string, skipValidation = false) {
    super(value);
    if (skipValidation) return;
    if (!validateStringLength(value, 5, 64)) {
      throw new BadRequestError(
        validateStringLength(value, 65, Number.POSITIVE_INFINITY)
          ? 'Id is too long.'
          : 'Id is too short.',
      );
    }
    if (!Id.ALLOWED.test(value)) throw new BadRequestError('Id contains invalid characters.');
  }

  static create(value?: string): Id {
    return new Id(value ?? crypto.randomUUID());
  }

  /** Stored ids are trusted, so a legacy long id can still load. */
  static rehydrate(value: string): Id {
    return new Id(value, true);
  }

  static isValid(value: string): boolean {
    return validateStringLength(value, 5, 64) && Id.ALLOWED.test(value);
  }
}
