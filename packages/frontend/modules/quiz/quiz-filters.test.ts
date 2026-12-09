import { describe, expect, test } from 'bun:test';
import {
  normalizeQuestionType,
  parseQuestionTypeQuery,
  questionTypeLabel,
  resolveCurrentMidtermId,
} from './quiz-filters';

describe('question style filters', () => {
  test('reads repeated and comma-separated type params, ignoring unknown styles', () => {
    expect(
      parseQuestionTypeQuery(
        '?types=conceptual,scenario&type=application&types=nonsense&type=analytical',
      ),
    ).toEqual(['conceptual', 'scenario', 'application', 'analytical']);
    expect(parseQuestionTypeQuery('?type=direct')).toEqual(['direct']);
    expect(parseQuestionTypeQuery('?types=diect')).toEqual(['direct']);
    expect(parseQuestionTypeQuery('?types=')).toEqual([]);
  });

  test('normalizes common spellings and labels defensively', () => {
    expect(normalizeQuestionType(' Scenarios ')).toBe('scenario');
    expect(normalizeQuestionType('APPLICATIONS')).toBe('application');
    expect(normalizeQuestionType('diect')).toBe('direct');
    expect(normalizeQuestionType('direct mcq')).toBe('direct');
    expect(normalizeQuestionType('direct-mcq')).toBe('direct');
    expect(normalizeQuestionType('direct_mcq')).toBe('direct');
    expect(normalizeQuestionType('directquestion')).toBe('direct');
    expect(normalizeQuestionType('unknown')).toBeUndefined();
    expect(questionTypeLabel('analytical')).toBe('Analytical');
    expect(questionTypeLabel('direct')).toBe('Direct');
    expect(questionTypeLabel(undefined)).toBeNull();
  });
});

describe('current midterm resolution', () => {
  test('prefers the admin-configured current midterm', () => {
    expect(
      resolveCurrentMidtermId(
        'current-midterm',
        [{ midtermId: 'progress-midterm', current: true }],
        [{ id: 'catalog-midterm', isActive: true }],
      ),
    ).toBe('current-midterm');
  });

  test('falls back to progress then catalog active flags', () => {
    expect(
      resolveCurrentMidtermId(
        null,
        [{ midtermId: 'progress-midterm', isActive: true }],
        [{ id: 'catalog-midterm', isActive: true }],
      ),
    ).toBe('progress-midterm');
    expect(resolveCurrentMidtermId(null, [], [{ id: 'catalog-midterm', isActive: true }])).toBe(
      'catalog-midterm',
    );
    expect(resolveCurrentMidtermId(null)).toBe('');
  });
});
