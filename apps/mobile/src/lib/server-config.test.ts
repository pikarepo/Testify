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
  test('derives auth and update origins from the API URL', () => {
    const config = defaultsFromApiBaseUrl('https://api.example.com/api/');
    expect(config).toEqual({
      apiBaseUrl: 'https://api.example.com/api',
      authBaseUrl: 'https://api.example.com',
      updateBaseUrl: 'https://api.example.com',
      custom: false,
    });
  });

  test('accepts a missing scheme', () => {
    expect(defaultsFromApiBaseUrl('localhost:8000/api').apiBaseUrl).toBe(
      'http://localhost:8000/api',
    );
  });

  test('throws for a relative URL', () => {
    expect(() => defaultsFromApiBaseUrl('/api')).toThrow();
  });
});

describe('parseServerConfig', () => {
  test('round-trips a saved config', () => {
    const saved = {
      apiBaseUrl: 'https://new.example.com/api',
      authBaseUrl: 'https://new.example.com',
      updateBaseUrl: 'https://files.example.com',
      custom: true,
    };
    expect(parseServerConfig(serializeServerConfig(saved))).toEqual(saved);
  });

  test('rejects unknown versions and malformed records', () => {
    expect(parseServerConfig(null)).toBeNull();
    expect(parseServerConfig('text')).toBeNull();
    expect(parseServerConfig({ v: 999, custom: true })).toBeNull();
    expect(parseServerConfig({ v: 1, custom: 'yes' })).toBeNull();
    expect(
      parseServerConfig({ v: 1, custom: true, apiBaseUrl: 'https://x.example/api' }),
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
  test('accepts a full custom set', () => {
    const result = validateServerConfig({
      apiBaseUrl: 'https://new.example.com/api',
      authBaseUrl: 'https://auth.example.com',
      updateBaseUrl: 'https://files.example.com',
    });
    expect(result.ok).toBe(true);
    expect(result.value).toEqual({
      apiBaseUrl: 'https://new.example.com/api',
      authBaseUrl: 'https://auth.example.com',
      updateBaseUrl: 'https://files.example.com',
      custom: true,
    });
  });

  test('empty auth/update fall back to the API origin', () => {
    const result = validateServerConfig({ apiBaseUrl: 'example.com/api' });
    expect(result.ok).toBe(true);
    expect(result.value?.apiBaseUrl).toBe('http://example.com/api');
    expect(result.value?.authBaseUrl).toBe('http://example.com');
    expect(result.value?.updateBaseUrl).toBe('http://example.com');
  });

  test('rejects a missing /api suffix and bad URLs', () => {
    expect(validateServerConfig({ apiBaseUrl: '' }).ok).toBe(false);
    expect(validateServerConfig({ apiBaseUrl: 'https://example.com' }).ok).toBe(false);
    expect(validateServerConfig({ apiBaseUrl: 'ftp://example.com/api' }).ok).toBe(false);
    expect(
      validateServerConfig({ apiBaseUrl: 'https://example.com/api', authBaseUrl: 'not a url::' })
        .ok,
    ).toBe(false);
  });
});

describe('update URLs', () => {
  test('build check and download URLs on the update origin', () => {
    const config = defaultsFromApiBaseUrl('https://api.example.com/api');
    expect(updateCheckUrl(config, 42)).toBe(
      'https://api.example.com/api/app/version/check?versionCode=42',
    );
    expect(updateDownloadUrl(config)).toBe('https://api.example.com/api/app/version/download');
  });
});
