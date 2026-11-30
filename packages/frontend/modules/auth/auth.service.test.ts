import type { ProfileSnapshot } from 'app-domain';
import { afterEach, describe, expect, test } from 'bun:test';
import { authAdapter } from '../../adapters/auth';
import type { AuthSessionPayload } from '../../adapters/auth';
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

function installWindow(search: string, hash: string): string[] {
  const replaced: string[] = [];
  const location = { pathname: '/', search, hash };
  globalThis.window = {
    location,
    history: {
      replaceState: (_state: unknown, _title: string, url: string) => {
        replaced.push(url);
      },
    },
  } as unknown as Window & typeof globalThis;
  return replaced;
}

describe('completeGoogleSignIn OAuth callback handling', () => {
  test('ignores and scrubs tokens supplied in the query string', async () => {
    const replaced = installWindow(
      '?access_token=query-token&refresh_token=query-refresh&expires_in=3600&keep=1',
      '',
    );
    let getCalls = 0;
    http.get = (async () => {
      getCalls += 1;
      return profile;
    }) as typeof http.get;

    const result = await completeGoogleSignIn();

    expect(result).toBeNull();
    expect(getCalls).toBe(0);
    expect(replaced).toEqual(['/?keep=1']);
  });

  test('accepts fragment tokens, verifies them, and scrubs both URL parts', async () => {
    const replaced = installWindow(
      '?access_token=query-token&refresh_token=query-refresh&keep=1',
      '#access_token=hash-token&refresh_token=hash-refresh&expires_in=60&token_type=bearer',
    );
    const authorizationHeaders: Array<string | undefined> = [];
    http.get = (async (_url: string, options?: { headers?: Record<string, string> }) => {
      authorizationHeaders.push(options?.headers?.Authorization);
      return profile;
    }) as typeof http.get;
    const stored: AuthSessionPayload[] = [];
    authAdapter.setSession = (async (payload) => {
      stored.push(payload);
    }) as typeof authAdapter.setSession;

    const result = await completeGoogleSignIn();

    expect(authorizationHeaders).toEqual(['Bearer hash-token']);
    expect(result?.session.accessToken).toBe('hash-token');
    expect(result?.session.refreshToken).toBe('hash-refresh');
    expect(stored[0]?.profile).toEqual(profile);
    expect(replaced).toEqual(['/?keep=1']);
  });

  test('scrubs fragment error params without persisting a session', async () => {
    const replaced = installWindow('', '#error=access_denied&error_description=Denied');
    http.get = (async () => profile) as typeof http.get;
    let setSessionCalls = 0;
    authAdapter.setSession = (async () => {
      setSessionCalls += 1;
    }) as typeof authAdapter.setSession;

    await expect(completeGoogleSignIn()).rejects.toThrow('Denied');
    expect(setSessionCalls).toBe(0);
    expect(replaced).toEqual(['/']);
  });

  test('keeps query error diagnostics for the toast but scrubs them', async () => {
    const replaced = installWindow('?error=access_denied&error_description=Denied&keep=1', '');

    await expect(completeGoogleSignIn()).rejects.toThrow('Denied');
    expect(replaced).toEqual(['/?keep=1']);
  });
});
