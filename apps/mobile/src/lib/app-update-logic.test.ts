import { describe, expect, test } from 'bun:test';
import {
  checksumMatches,
  decideUpdate,
  downloadedSizeMatches,
  formatBytes,
  parseReleaseCheck,
  parseReleaseMetadata,
  type ReleaseMetadata,
} from './app-update-logic';

const SHA = 'a'.repeat(64);

const metadata: ReleaseMetadata = {
  version: '2.0.0',
  versionCode: 5,
  minimumSupportedVersionCode: 3,
  releaseDate: '2026-01-01T00:00:00.000Z',
  apk: { size: 1_234_567, sha256: SHA },
};

function checkBody(overrides: Record<string, unknown> = {}): unknown {
  return {
    success: true,
    data: {
      available: true,
      version: '2.0.0',
      versionCode: 5,
      minimumSupportedVersionCode: 3,
      releaseDate: '2026-01-01T00:00:00.000Z',
      apk: { size: 1_234_567, sha256: SHA, filename: '5-abc.apk' },
      forceUpdate: false,
      ...overrides,
    },
  };
}

describe('parseReleaseMetadata', () => {
  test('accepts a well-formed metadata object and ignores extra fields', () => {
    const parsed = parseReleaseMetadata({
      version: '2.0.0',
      versionCode: 5,
      minimumSupportedVersionCode: 3,
      releaseDate: '2026-01-01T00:00:00.000Z',
      apk: { size: 100, sha256: SHA.toUpperCase(), filename: 'never-trusted.apk' },
    });
    expect(parsed).toEqual({
      version: '2.0.0',
      versionCode: 5,
      minimumSupportedVersionCode: 3,
      releaseDate: '2026-01-01T00:00:00.000Z',
      apk: { size: 100, sha256: SHA },
    });
  });

  test('rejects malformed metadata', () => {
    expect(parseReleaseMetadata(null)).toBeNull();
    expect(parseReleaseMetadata({ ...metadata, versionCode: 0 })).toBeNull();
    expect(parseReleaseMetadata({ ...metadata, versionCode: 1.5 })).toBeNull();
    expect(parseReleaseMetadata({ ...metadata, apk: { size: 0, sha256: SHA } })).toBeNull();
    expect(
      parseReleaseMetadata({ ...metadata, apk: { size: 100, sha256: 'short' } }),
    ).toBeNull();
  });
});

describe('parseReleaseCheck', () => {
  test('parses an available update', () => {
    const result = parseReleaseCheck(checkBody());
    expect(result?.available).toBe(true);
    expect(result?.metadata?.versionCode).toBe(5);
    expect(result?.metadata?.apk.sha256).toBe(SHA);
  });

  test('parses no-update and force responses', () => {
    expect(parseReleaseCheck({ success: true, data: { available: false } })).toEqual({
      available: false,
    });
    expect(parseReleaseCheck(checkBody({ forceUpdate: true }))?.forceUpdate).toBe(true);
  });

  test('rejects failure envelopes and malformed bodies', () => {
    expect(parseReleaseCheck({ success: false, error: { code: 'X' } })).toBeNull();
    expect(parseReleaseCheck(null)).toBeNull();
    expect(parseReleaseCheck(checkBody({ versionCode: 'five' }))).toBeNull();
  });
});

describe('decideUpdate', () => {
  test('compares versionCode only', () => {
    expect(decideUpdate(5, metadata)).toBe('none');
    expect(decideUpdate(6, metadata)).toBe('none');
    expect(decideUpdate(4, metadata)).toBe('available');
  });

  test('forces when below the minimum supported code', () => {
    expect(decideUpdate(2, metadata)).toBe('force');
    expect(decideUpdate(3, metadata)).toBe('available');
    expect(decideUpdate(1, metadata)).toBe('force');
  });

  test('ignores invalid current codes', () => {
    expect(decideUpdate(-1, metadata)).toBe('none');
    expect(decideUpdate(Number.NaN, metadata)).toBe('none');
  });
});

describe('download verification helpers', () => {
  test('size must match exactly', () => {
    expect(downloadedSizeMatches(metadata, 1_234_567)).toBe(true);
    expect(downloadedSizeMatches(metadata, 1_234_566)).toBe(false);
    expect(downloadedSizeMatches(metadata, Number.NaN)).toBe(false);
  });

  test('checksum comparison is case-insensitive', () => {
    expect(checksumMatches(metadata, SHA)).toBe(true);
    expect(checksumMatches(metadata, SHA.toUpperCase())).toBe(true);
    expect(checksumMatches(metadata, 'b'.repeat(64))).toBe(false);
  });
});

describe('formatBytes', () => {
  test('formats common sizes', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(42_000_000)).toBe('40.1 MB');
    expect(formatBytes(-1)).toBe('unknown size');
  });
});
