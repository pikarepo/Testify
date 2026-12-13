import type { Id } from 'app-shared';
import { validateNonEmptyString, validateStringLength } from 'app-shared';
import { BadRequestError } from '../../../errors/app-error';

const MAX_ATTEMPT_ID_LENGTH = 100;

/**
 * Attempt identifier. `create` checks the value; `rehydrate` trusts stored
 * state, so a legacy row can never fail to load.
 */
export class AttemptId {
  private constructor(readonly value: Id) {}

  static create(value: string): AttemptId {
    if (!validateNonEmptyString(value)) {
      throw new BadRequestError('An attempt id is required.');
    }
    const trimmed = value.trim();
    if (!validateStringLength(trimmed, 0, MAX_ATTEMPT_ID_LENGTH)) {
      throw new BadRequestError(
        `An attempt id must be at most ${MAX_ATTEMPT_ID_LENGTH} characters.`,
      );
    }
    return new AttemptId(trimmed);
  }

  /** No validation: persisted ids are trusted. */
  static rehydrate(value: string): AttemptId {
    return new AttemptId(value);
  }

  equals(other: AttemptId): boolean {
    return this.value === other.value;
  }

  toString(): string {
    return this.value;
  }

  toJSON(): string {
    return this.value;
  }
}
