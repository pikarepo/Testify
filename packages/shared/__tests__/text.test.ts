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

  test('returns an empty string for empty and whitespace-only input', () => {
    expect(canonicalText('')).toBe('');
    expect(canonicalText('   ')).toBe('');
    expect(canonicalTextKey('\u00a0 \t\n')).toBe('');
  });

  test('collapses tabs and newlines to one space', () => {
    expect(canonicalText('a\tb\nc  d')).toBe('a b c d');
    expect(canonicalTextKey('A\tB\nC')).toBe('a b c');
  });

  test('returns an empty string for null, undefined and non-string input', () => {
    expect(canonicalText(null)).toBe('');
    expect(canonicalText(undefined)).toBe('');
    expect(canonicalText(42)).toBe('');
    expect(canonicalTextKey(null)).toBe('');
    expect(canonicalTextKey(undefined)).toBe('');
    expect(canonicalTextKey({})).toBe('');
  });

  test('keeps zero-width and soft hyphen characters as part of the text', () => {
    expect(canonicalTextKey('a\u200bb')).toBe('a\u200bb');
    expect(canonicalTextKey('a\u00adb')).toBe('a\u00adb');
    expect(canonicalTextKey('\u200b')).toBe('\u200b');
  });

  test('lowercases Turkish dotted and dotless i without equating them', () => {
    expect(canonicalTextKey('İ')).toBe('i\u0307');
    expect(canonicalTextKey('I')).toBe('i');
    expect(canonicalTextKey('ı')).toBe('ı');
    expect(canonicalTextKey('I')).not.toBe(canonicalTextKey('İ'));
  });

  test('canonicalText preserves case while the key lowercases it', () => {
    expect(canonicalText('  Hello   World ')).toBe('Hello World');
    expect(canonicalTextKey('  Hello   World ')).toBe('hello world');
  });
});
