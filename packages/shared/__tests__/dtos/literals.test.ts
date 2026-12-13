import { describe, expect, test } from 'bun:test';
import {
  ASSIGNMENT_TYPES,
  ATTEMPT_STATUSES,
  CHAPTER_CONTENT_KINDS,
  CONTENT_LINK_KINDS,
  DIFFICULTY_LEVELS,
  DIFFICULTY_MODES,
  GAP_LEVELS,
  GRADING_STATUSES,
  PAPER_SUBMISSION_STATUSES,
  QUESTION_KINDS,
  QUESTION_TYPES,
  ROLES,
} from '../../literals';

describe('literal lists', () => {
  test('expose the exact public values with no duplicates', () => {
    const lists: ReadonlyArray<readonly string[]> = [
      QUESTION_KINDS,
      QUESTION_TYPES,
      DIFFICULTY_LEVELS,
      DIFFICULTY_MODES,
      GRADING_STATUSES,
      ASSIGNMENT_TYPES,
      GAP_LEVELS,
      CHAPTER_CONTENT_KINDS,
      PAPER_SUBMISSION_STATUSES,
      CONTENT_LINK_KINDS,
      ROLES,
      ATTEMPT_STATUSES,
    ];
    for (const list of lists) {
      expect(new Set(list).size).toBe(list.length);
      expect(list.length).toBeGreaterThan(0);
    }
  });

  test('keep the expected values for question and role lists', () => {
    expect(QUESTION_KINDS).toEqual(['mcq', 'short_answer', 'long_answer']);
    expect(QUESTION_TYPES).toEqual([
      'conceptual',
      'scenario',
      'application',
      'analytical',
      'direct',
    ]);
    expect(DIFFICULTY_LEVELS).toEqual(['easy', 'moderate', 'difficult']);
    expect(DIFFICULTY_MODES).toEqual(['easy', 'moderate', 'difficult', 'mixed']);
    expect(ROLES).toEqual(['student', 'admin']);
    expect(ATTEMPT_STATUSES).toEqual(['in_progress', 'submitted']);
  });
});
