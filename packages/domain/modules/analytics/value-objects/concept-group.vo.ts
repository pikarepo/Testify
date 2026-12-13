import type { ConceptStat, conceptType, Id, nameType } from 'app-shared';
import { GapLevelVO } from './gap-level.vo';
import { StatGroupVO } from './stat-group.vo';

export class ConceptGroupVO {
  private readonly stats: StatGroupVO;

  constructor(
    readonly concept: conceptType,
    readonly categoryId: Id,
    readonly categoryName: nameType,
  ) {
    this.stats = new StatGroupVO(`${categoryId}::${concept}`, concept);
  }

  add(isCorrect: boolean): void {
    this.stats.add(isCorrect);
  }

  toReadModel(): ConceptStat {
    return {
      ...this.stats.toReadModel(),
      concept: this.concept,
      categoryId: this.categoryId,
      categoryName: this.categoryName,
      gapLevel: GapLevelVO.from(this.stats.percentage, this.stats.total).value,
    };
  }
}
