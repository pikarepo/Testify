import { describe, expect, test } from 'bun:test';
import type { GapLevel } from 'app-shared';
import { ConceptGroupVO } from '../modules/analytics/value-objects/concept-group.vo';
import { GapLevelVO } from '../modules/analytics/value-objects/gap-level.vo';
import { StatGroupVO } from '../modules/analytics/value-objects/stat-group.vo';

describe('GapLevelVO', () => {
  const cases: Array<[number, number, GapLevel]> = [
    [0, 0, 'critical'],
    [49, 10, 'critical'],
    [50, 10, 'weak'],
    [60, 10, 'developing'],
    [75, 10, 'solid'],
    [90, 10, 'strong'],
    [100, 10, 'strong'],
  ];

  for (const [percentage, total, expected] of cases) {
    test(`${percentage}% of ${total} is ${expected}`, () => {
      expect(GapLevelVO.from(percentage, total).value).toBe(expected);
    });
  }
});

describe('StatGroupVO', () => {
  test('accumulates answers and computes the rounded percentage', () => {
    const group = new StatGroupVO('voltage', 'Voltage');
    group.add(true);
    group.add(false);
    group.add(true);

    expect(group.toReadModel()).toEqual({
      key: 'voltage',
      label: 'Voltage',
      total: 3,
      correct: 2,
      percentage: 66.67,
    });
  });

  test('an empty group has no correct answers', () => {
    const group = new StatGroupVO('empty', 'Empty');

    expect(group.total).toBe(0);
    expect(group.correct).toBe(0);
    expect(group.percentage).toBe(0);
  });
});

describe('ConceptGroupVO', () => {
  test('keeps the concept and category labels with its gap level', () => {
    const group = new ConceptGroupVO('voltage definition', 'voltage', 'Voltage');
    group.add(false);
    group.add(false);

    expect(group.toReadModel()).toMatchObject({
      key: 'voltage::voltage definition',
      label: 'voltage definition',
      concept: 'voltage definition',
      categoryId: 'voltage',
      categoryName: 'Voltage',
      total: 2,
      correct: 0,
      percentage: 0,
      gapLevel: 'critical',
    });
  });
});
