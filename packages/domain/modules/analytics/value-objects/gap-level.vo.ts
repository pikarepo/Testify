import type { GapLevel } from 'app-shared';

const THRESHOLDS: ReadonlyArray<readonly [number, GapLevel]> = [
  [90, 'strong'],
  [75, 'solid'],
  [60, 'developing'],
  [50, 'weak'],
];

export class GapLevelVO {
  private constructor(readonly value: GapLevel) {}

  static from(percentage: number, total: number): GapLevelVO {
    if (total === 0) return new GapLevelVO('critical');
    const match = THRESHOLDS.find(([threshold]) => percentage >= threshold);
    return new GapLevelVO(match?.[1] ?? 'critical');
  }
}
