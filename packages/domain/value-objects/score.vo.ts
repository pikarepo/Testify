import { BadRequestError } from '../errors/app-error';

/** Immutable correct/total pair that owns percentage rounding. */
export class Score {
  private constructor(
    readonly correct: number,
    readonly total: number,
  ) {}

  static from(correct: number, total: number): Score {
    if (!Number.isInteger(correct) || !Number.isInteger(total)) {
      throw new BadRequestError('Score values must be whole numbers.');
    }
    if (total < 0 || correct < 0 || correct > total) {
      throw new BadRequestError('Score values are out of range.');
    }
    return new Score(correct, total);
  }

  /** Single source of truth for percentage rounding across the domain. */
  static percentageOf(correct: number, total: number): number {
    if (total === 0) return 0;
    return Math.round((correct / total) * 10_000) / 100;
  }

  get percentage(): number {
    return Score.percentageOf(this.correct, this.total);
  }

  get wrong(): number {
    return this.total - this.correct;
  }
}
