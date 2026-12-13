import type { GroupStat } from 'app-shared';
import { Score } from '../../../value-objects/score.vo';

export class StatGroupVO {
  private _correct = 0;
  private _total = 0;

  constructor(
    readonly key: string,
    readonly label: string,
  ) {}

  get correct(): number {
    return this._correct;
  }

  get percentage(): number {
    return Score.percentageOf(this._correct, this._total);
  }

  get total(): number {
    return this._total;
  }

  add(isCorrect: boolean): void {
    this._total += 1;
    if (isCorrect) this._correct += 1;
  }

  toReadModel(): GroupStat {
    return {
      key: this.key,
      label: this.label,
      total: this.total,
      correct: this.correct,
      percentage: this.percentage,
    };
  }
}
