import { describe, expect, test } from 'bun:test';
import { canonicalText, canonicalTextKey } from '../lib/text';

describe('canonical text keys', () => {
  test('folds Unicode whitespace, including NBSP', () => {
    expect(canonicalTextKey('  Cafe\u00a0\u00a0Quiz  ')).toBe('cafe quiz');
  });

  test('folds composed and decomposed forms together', () => {
    expect(canonicalTextKey('Café')).toBe(canonicalTextKey('Cafe\u0301'));
  });

  test('keeps Urdu and emoji intact', () => {
    expect(canonicalText('  اردو 😀  ')).toBe('اردو 😀');
    expect(canonicalTextKey('اردو 😀')).toBe('اردو 😀');
  });
});
