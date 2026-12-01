import { describe, expect, test } from 'bun:test';
import { firstGrapheme, graphemeTruncate, initials } from '../format';

describe('grapheme-safe formatting helpers', () => {
  test('graphemeTruncate never splits surrogate pairs or ZWJ emoji', () => {
    const emojis = '😀'.repeat(10);
    expect(graphemeTruncate(emojis, 4)).toBe('😀😀😀😀');

    const family = '👨‍👩‍👧‍👦';
    expect(graphemeTruncate(`${family}abc`, 1)).toBe(family);
  });

  test('graphemeTruncate preserves Urdu characters and combining marks', () => {
    const text = 'فزکس کے سوالات';
    expect(graphemeTruncate(text, 4)).toBe('فزکس');
  });

  test('firstGrapheme and initials handle emoji and Urdu names cleanly', () => {
    expect(firstGrapheme('😀 Hello')).toBe('😀');
    expect(initials('😀 علی')).toBe('😀ع');
    expect(initials('محمد احمد')).toBe('ما');
  });
});
