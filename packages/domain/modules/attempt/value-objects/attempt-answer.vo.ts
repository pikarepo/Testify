import type { Id } from 'app-shared';
import {
  coerceIntSchema,
  optionIndexSchema,
  validateMinMax,
  validateNonEmptyString,
} from 'app-shared';
import { BadRequestError } from '../../../errors/app-error';

const LAST_OPTION_INDEX = 3;

/** Shared option range: 0 to 3 (see `optionIndexSchema`). */

/**
 * One answer to one question. A selected option is an index from 0 to 3, or
 * `null` for a written answer.
 */
export class AnswerVO {
  private constructor(
    readonly questionId: Id,
    readonly selectedOption: number | null,
  ) {}

  static create(questionId: Id, selectedOption: number | null): AnswerVO {
    if (!validateNonEmptyString(questionId)) {
      throw new BadRequestError('An answer needs a question id.');
    }
    if (selectedOption !== null) {
      const isWhole =
        validateMinMax(selectedOption, selectedOption) &&
        coerceIntSchema.safeParse(selectedOption).success &&
        coerceIntSchema.parse(selectedOption) === selectedOption;
      if (!isWhole) {
        throw new BadRequestError('A selected option must be a whole number or null.');
      }
      if (!optionIndexSchema.safeParse(selectedOption).success) {
        throw new BadRequestError(
          `A selected option must be between 0 and ${LAST_OPTION_INDEX} or null.`,
        );
      }
    }
    return new AnswerVO(questionId.trim(), selectedOption);
  }

  /** No validation: persisted answers are trusted. */
  static rehydrate(questionId: Id, selectedOption: number | null): AnswerVO {
    return new AnswerVO(questionId, selectedOption);
  }

  get hasSelection(): boolean {
    return this.selectedOption !== null;
  }

  equals(other: AnswerVO): boolean {
    return this.questionId === other.questionId && this.selectedOption === other.selectedOption;
  }

  toJSON(): { questionId: Id; selectedOption: number | null } {
    return { questionId: this.questionId, selectedOption: this.selectedOption };
  }
}
