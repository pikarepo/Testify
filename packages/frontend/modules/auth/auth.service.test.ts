import { afterEach, describe, expect, test } from 'bun:test';
import type { ProfileSnapshot } from 'app-domain';
import type { AuthSessionPayload } from '../../adapters/auth';
import { authAdapter } from '../../adapters/auth';
import { http } from '../../lib';
import { completeGoogleSignIn } from './auth.service';

const profile: ProfileSnapshot = {
  id: 'user-1',
  email: 'user@example.com',
  fullName: 'Test User',
  role: 'student',
  createdAt: '2026-01-01T00:00:00.000Z',
};

const originalWindow = globalThis.window;
const originalGet = http.get;
const originalSetSession = authAdapter.setSession;

afterEach(() => {
  globalThis.window = originalWindow;
  http.get = originalGet;
  authAdapter.setSession = originalSetSession;
});

function installWindow(search: string): string[] {
  const replaced: string[] = [];
  globalThis.window = {
    location: { pathname: '/', search, hash: '' },
    history: {
      replaceState: (_state: unknown, _title: string, url: string) => {
        replaced.push(url);
      },
    },
  } as unknown as Window & typeof globalThis;
  return replaced;
}

describe('completeGoogleSignIn cookie callback handling', () => {
  test('does nothing without a callback marker', async () => {
    installWindow('?keep=1');
    let getCalls = 0;
    http.get = (async () => {
      getCalls += 1;
      return profile;
    }) as typeof http.get;

    expect(await completeGoogleSignIn()).toBeNull();
    expect(getCalls).toBe(0);
  });

  test('verifies the cookie through /auth/me and caches only the profile', async () => {
    const replaced = installWindow('?auth=google&keep=1');
    const requests: Array<{
      url: string;
      headers?: Record<string, string>;
    }> = [];
    http.get = (async (url: string, options?: { headers?: Record<string, string> }) => {
      requests.push({ url, headers: options?.headers });
      return profile;
    }) as typeof http.get;
    const stored: AuthSessionPayload[] = [];
    authAdapter.setSession = (async (payload) => {
      stored.push(payload);
    }) as typeof authAdapter.setSession;

    const result = await completeGoogleSignIn();

    expect(requests).toEqual([{ url: '/auth/me', headers: undefined }]);
    expect(requests[0]?.headers?.Authorization).toBeUndefined();
    expect(result?.profile).toEqual(profile);
    expect(stored[0]).toEqual({ profile });
    expect(replaced).toEqual(['/?keep=1']);
  });

  test('uses a shared profile fetcher when one is provided', async () => {
    installWindow('?auth=google&keep=1');
    let httpCalls = 0;
    http.get = (async () => {
      httpCalls += 1;
      return profile;
    }) as typeof http.get;
    const stored: AuthSessionPayload[] = [];
    authAdapter.setSession = (async (payload) => {
      stored.push(payload);
    }) as typeof authAdapter.setSession;

    const result = await completeGoogleSignIn(async () => profile);

    expect(httpCalls).toBe(0);
    expect(result?.profile).toEqual(profile);
    expect(stored).toEqual([{ profile }]);
  });

  test('surfaces callback errors and scrubs them without persisting a session', async () => {
    const replaced = installWindow(
      '?auth=error&error=access_denied&error_description=Denied&keep=1',
    );
    let setSessionCalls = 0;
    authAdapter.setSession = (async () => {
      setSessionCalls += 1;
    }) as typeof authAdapter.setSession;

    await expect(completeGoogleSignIn()).rejects.toThrow('Denied');
    expect(setSessionCalls).toBe(0);
    expect(replaced).toEqual(['/?keep=1']);
  });

  test('scrubs provider error diagnostics', async () => {
    const replaced = installWindow('?error=access_denied&error_description=Denied&keep=1');

    await expect(completeGoogleSignIn()).rejects.toThrow('Denied');
    expect(replaced).toEqual(['/?keep=1']);
  });
});
