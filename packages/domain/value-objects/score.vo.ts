import { coerceIntSchema, validateMinMax } from 'app-shared';
import { BadRequestError } from '../errors/app-error';

export class Score {
  private constructor(
    readonly correct: number,
    readonly total: number,
  ) {}

  static create(correct: number, total: number): Score {
    return Score.from(correct, total);
  }

  static from(correct: number, total: number): Score {
    const areWholeNumbers =
      validateMinMax(correct, correct) &&
      validateMinMax(total, total) &&
      coerceIntSchema.safeParse(correct).success &&
      coerceIntSchema.safeParse(total).success &&
      coerceIntSchema.parse(correct) === correct &&
      coerceIntSchema.parse(total) === total;
    if (!areWholeNumbers) {
      throw new BadRequestError('Score values must be whole numbers.');
    }
    if (!validateMinMax(0, correct) || !validateMinMax(correct, total)) {
      throw new BadRequestError('Score values are out of range.');
    }
    return new Score(correct, total);
  }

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

export { Score as ScoreVO };
