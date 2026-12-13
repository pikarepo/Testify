import { titleSchema, validateStringLength } from 'app-shared';
import { BadRequestError } from '../../../errors/app-error';
import { StringVO } from '../../../value-objects/string.vo';

const MIN_TITLE_LENGTH = 2;
const MAX_TITLE_LENGTH = 160;

/** A chapter or topic title: trimmed text, 2 to 160 characters (shared title rule). */
export class CatalogTitle extends StringVO {
  private constructor(value: string, skipValidation = false) {
    super(value, skipValidation);
  }

  static create(value: string): CatalogTitle {
    if (!validateStringLength(value, 0, Number.POSITIVE_INFINITY)) {
      throw new BadRequestError('A title must be text.');
    }
    const trimmed = value.trim();
    if (
      !validateStringLength(trimmed, MIN_TITLE_LENGTH, MAX_TITLE_LENGTH) ||
      !titleSchema.safeParse(trimmed).success
    ) {
      throw new BadRequestError(
        `A title must be ${MIN_TITLE_LENGTH} to ${MAX_TITLE_LENGTH} characters.`,
      );
    }
    return new CatalogTitle(trimmed);
  }

  /** Stored titles skip every check. */
  static rehydrate(value: string): CatalogTitle {
    return new CatalogTitle(value, true);
  }
}
