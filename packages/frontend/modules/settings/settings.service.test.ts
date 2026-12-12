import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { http } from '../../lib';
import { settingsService } from './settings.service';

const original = { get: http.get, patch: http.patch };

interface CapturedCall {
  method: string;
  url: string;
  body?: unknown;
  options?: unknown;
}

let calls: CapturedCall[] = [];

beforeEach(() => {
  calls = [];
  http.get = (async (url: string, options?: unknown) => {
    calls.push({ method: 'GET', url, options });
    return {};
  }) as typeof http.get;
  http.patch = (async (url: string, body?: unknown) => {
    calls.push({ method: 'PATCH', url, body });
    return {};
  }) as typeof http.patch;
});

afterEach(() => {
  Object.assign(http, original);
});

describe('settings service', () => {
  test('reads and updates the admin security settings', async () => {
    const controller = new AbortController();
    await settingsService.get({ signal: controller.signal });
    await settingsService.update({ maxAttempts: 3 } as never);

    expect(calls[0]).toMatchObject({ method: 'GET', url: '/admin/settings' });
    expect(calls[0]?.options).toEqual({ signal: controller.signal });
    expect(calls[1]).toMatchObject({
      method: 'PATCH',
      url: '/admin/settings',
      body: { maxAttempts: 3 },
    });
  });
});
