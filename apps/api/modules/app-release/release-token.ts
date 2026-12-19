import { createHash, timingSafeEqual } from 'node:crypto';

const MIN_TOKEN_BYTES = 32;
const MIN_TOKEN_CHARS = 43;
const MAX_TOKEN_CHARS = 512;
const BASE64_CHARS = /^[A-Za-z0-9+/_-]+={0,2}$/;
const HEX_CHARS = /^[0-9a-fA-F]+$/;

/**
 * The CI publish token must carry at least 256 bits (32 random bytes). Accept
 * the standard secure encodings: 64+ hex characters, or at least 43 base64 /
 * base64url characters that decode to 32+ bytes. Short or malformed values are
 * rejected so publishing stays disabled instead of accepting a weak secret.
 */
export function isStrongReleaseToken(value: string | undefined): boolean {
  const token = value?.trim() ?? '';
  if (token.length < MIN_TOKEN_CHARS || token.length > MAX_TOKEN_CHARS) return false;

  if (HEX_CHARS.test(token)) {
    return token.length >= 64 && token.length % 2 === 0;
  }
  if (!BASE64_CHARS.test(token)) return false;

  const unpadded = token.replace(/=+$/, '');
  if (unpadded.length % 4 === 1) return false;

  const base64 = unpadded.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  return Buffer.from(padded, 'base64').length >= MIN_TOKEN_BYTES;
}

/**
 * Compares two tokens through fixed-length SHA-256 digests with a timing-safe
 * equality check, so neither the value nor its length leaks through timing.
 */
export function releaseTokensMatch(provided: string, configured: string): boolean {
  const left = createHash('sha256').update(provided, 'utf8').digest();
  const right = createHash('sha256').update(configured, 'utf8').digest();
  return timingSafeEqual(left, right);
}
