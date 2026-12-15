import { describe, expect, test } from 'bun:test';
import {
  defaultsFromApiBaseUrl,
  parseServerConfig,
  serializeServerConfig,
  updateCheckUrl,
  updateDownloadUrl,
  validateServerConfig,
} from './server-config';

describe('defaultsFromApiBaseUrl', () => {
  test('keeps the one API URL only', () => {
    const config = defaultsFromApiBaseUrl('https://api.example.com/api/');
    expect(config).toEqual({
      apiBaseUrl: 'https://api.example.com/api',
      custom: false,
    });
  });

  test('accepts a missing scheme', () => {
    expect(defaultsFromApiBaseUrl('localhost:8000/api').apiBaseUrl).toBe(
      'http://localhost:8000/api',
    );
  });

  test('adds /api when only the host is given', () => {
    expect(defaultsFromApiBaseUrl('https://api.example.com').apiBaseUrl).toBe(
      'https://api.example.com/api',
    );
  });

  test('throws for a relative URL', () => {
    expect(() => defaultsFromApiBaseUrl('/api')).toThrow();
  });
});

describe('parseServerConfig', () => {
  test('round-trips a saved v2 config', () => {
    const saved = {
      apiBaseUrl: 'https://new.example.com/api',
      custom: true,
    };
    expect(parseServerConfig(serializeServerConfig(saved))).toEqual(saved);
  });

  test('migrates a v1 record: keeps only the API URL, drops auth and update', () => {
    const migrated = parseServerConfig({
      v: 1,
      custom: true,
      apiBaseUrl: 'https://new.example.com/api',
      authBaseUrl: 'https://auth.example.com',
      updateBaseUrl: 'https://files.example.com',
    });
    expect(migrated).toEqual({
      apiBaseUrl: 'https://new.example.com/api',
      custom: true,
    });
  });

  test('migrates a v1 record without the /api suffix', () => {
    const migrated = parseServerConfig({
      v: 1,
      custom: false,
      apiBaseUrl: 'https://old.example.com',
      authBaseUrl: 'https://old.example.com',
      updateBaseUrl: 'https://old.example.com',
    });
    expect(migrated).toEqual({
      apiBaseUrl: 'https://old.example.com/api',
      custom: false,
    });
  });

  test('rejects unknown versions and malformed records', () => {
    expect(parseServerConfig(null)).toBeNull();
    expect(parseServerConfig('text')).toBeNull();
    expect(parseServerConfig({ v: 999, custom: true })).toBeNull();
    expect(parseServerConfig({ v: 2, custom: 'yes' })).toBeNull();
    expect(parseServerConfig({ v: 2, custom: true })).toBeNull();
    expect(
      parseServerConfig({
        v: 2,
        custom: false,
        apiBaseUrl: 'ftp://x.example/api',
      }),
    ).toBeNull();
    expect(
      parseServerConfig({
        v: 1,
        custom: false,
        apiBaseUrl: 'ftp://x.example/api',
        authBaseUrl: 'https://x.example',
        updateBaseUrl: 'https://x.example',
      }),
    ).toBeNull();
  });
});

describe('validateServerConfig', () => {
  test('accepts the one custom URL', () => {
    const result = validateServerConfig('https://new.example.com/api');
    expect(result.ok).toBe(true);
    expect(result.value).toEqual({
      apiBaseUrl: 'https://new.example.com/api',
      custom: true,
    });
  });

  test('adds the scheme and /api suffix when missing', () => {
    const result = validateServerConfig('example.com');
    expect(result.ok).toBe(true);
    expect(result.value?.apiBaseUrl).toBe('http://example.com/api');
  });

  test('rejects bad URLs', () => {
    expect(validateServerConfig('').ok).toBe(false);
    expect(validateServerConfig('ftp://example.com/api').ok).toBe(false);
    expect(validateServerConfig('https:///api').ok).toBe(false);
  });
});

describe('update URLs', () => {
  test('derive check and download URLs from the same API URL', () => {
    const config = defaultsFromApiBaseUrl('https://api.example.com/api');
    expect(updateCheckUrl(config, 42)).toBe(
      'https://api.example.com/api/app/version/check?versionCode=42',
    );
    expect(updateDownloadUrl(config)).toBe('https://api.example.com/api/app/version/download');
  });
});
