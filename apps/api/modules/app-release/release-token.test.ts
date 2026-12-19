import { describe, expect, test } from 'bun:test';
import { isStrongReleaseToken, releaseTokensMatch } from './release-token';

const base64Token = Buffer.alloc(32, 0x11).toString('base64url');
const hexToken = Buffer.alloc(32, 0x22).toString('hex');

describe('isStrongReleaseToken', () => {
  test('accepts 32-byte base64url, padded base64 and hex secrets', () => {
    expect(isStrongReleaseToken(base64Token)).toBe(true);
    expect(isStrongReleaseToken(Buffer.alloc(32, 0x33).toString('base64'))).toBe(true);
    expect(isStrongReleaseToken(hexToken)).toBe(true);
  });

  test('rejects missing, short and malformed tokens', () => {
    expect(isStrongReleaseToken(undefined)).toBe(false);
    expect(isStrongReleaseToken('')).toBe(false);
    expect(isStrongReleaseToken('route-test-token')).toBe(false);
    expect(isStrongReleaseToken('a'.repeat(42))).toBe(false);
    expect(isStrongReleaseToken('a'.repeat(32))).toBe(false);
    expect(isStrongReleaseToken('not a token with spaces')).toBe(false);
    expect(isStrongReleaseToken(`${base64Token}!`)).toBe(false);
    expect(isStrongReleaseToken('a'.repeat(513))).toBe(false);
  });
});

describe('releaseTokensMatch', () => {
  test('matches equal tokens and rejects different tokens', () => {
    expect(releaseTokensMatch(base64Token, base64Token)).toBe(true);
    expect(releaseTokensMatch(base64Token, hexToken)).toBe(false);
    expect(releaseTokensMatch('short', base64Token)).toBe(false);
  });
});
