import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { QueryClient } from '@tanstack/react-query';
import type { ProfileSnapshot } from 'app-domain';
import type { AuthAdapter } from '../../adapters/auth';
import { configureAuthAdapter } from '../../adapters/auth';
import { http } from '../../lib';
import { HttpError } from '../../lib/http-error';
import {
  AUTH_QUERY_KEY,
  AUTH_SESSION_QUERY_KEY,
  authStatusFor,
  clearUserScopedQueries,
  requestAuthSession,
  resetAuthSessionState,
} from './auth.hook';

function profile(id: string, fullName = 'Test User'): ProfileSnapshot {
  return {
    id,
    email: `${id}@example.com`,
    fullName,
    role: 'student',
    classId: 'class-1',
    semesterId: 'semester-1',
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

/** In-memory adapter so tests observe what the app would persist. */
function memoryAuth(initial: ProfileSnapshot | null = null) {
  let stored: ProfileSnapshot | null = initial;
  const writes: ProfileSnapshot[] = [];
  let clears = 0;
  const adapter: AuthAdapter = {
    isSignedIn: () => stored !== null,
    getProfile: async () => stored,
    setSession: async (payload) => {
      stored = payload.profile;
      writes.push(payload.profile);
    },
    updateProfile: async (next) => {
      stored = next;
    },
    clear: async () => {
      stored = null;
      clears += 1;
    },
  };
  return {
    adapter,
    get stored() {
      return stored;
    },
    writes,
    get clears() {
      return clears;
    },
  };
}

const originalGet = http.get;

beforeEach(() => {
  resetAuthSessionState();
  configureAuthAdapter(memoryAuth().adapter);
});

afterEach(() => {
  http.get = originalGet;
  resetAuthSessionState();
  configureAuthAdapter(memoryAuth().adapter);
});

describe('requestAuthSession', () => {
  test('returns the profile for a live cookie session with no cached profile', async () => {
    const account = memoryAuth(null);
    configureAuthAdapter(account.adapter);
    http.get = (async () => profile('user-a')) as typeof http.get;

    const client = new QueryClient();
    const result = await requestAuthSession(client);

    expect(result?.id).toBe('user-a');
    // The session is written back so request headers and the next page load
    // know a viewer is signed in.
    expect(account.stored?.id).toBe('user-a');
  });

  test('treats a 401 as an explicit unauthenticated answer, not an error', async () => {
    const account = memoryAuth(profile('stale-user'));
    configureAuthAdapter(account.adapter);
    http.get = (async () => {
      throw new HttpError(401, 'UNAUTHORIZED', 'No session');
    }) as typeof http.get;

    const client = new QueryClient();
    const result = await requestAuthSession(client);

    expect(result).toBeNull();
    expect(account.stored).toBeNull();
  });

  test('keeps a network failure as an error instead of reporting signed out', async () => {
    const account = memoryAuth(profile('user-a'));
    configureAuthAdapter(account.adapter);
    http.get = (async () => {
      throw new HttpError(0, 'NETWORK_ERROR', 'offline');
    }) as typeof http.get;

    const client = new QueryClient();

    await expect(requestAuthSession(client)).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
    });
    // The cached profile is not thrown away because the server was unreachable.
    expect(account.stored?.id).toBe('user-a');
  });

  test('drops the previous account data when a different viewer answers', async () => {
    const account = memoryAuth(profile('user-a'));
    configureAuthAdapter(account.adapter);
    const client = new QueryClient();
    client.setQueryData(['analytics', 'overview', 'user-a'], { private: true });
    client.setQueryData(['attempts', 'active', 'user-a'], { private: true });
    client.setQueryData(['catalog', 'semesters'], ['public']);

    http.get = (async () => profile('user-a')) as typeof http.get;
    await requestAuthSession(client);

    // First resolution only records the viewer; it must not wipe warm caches.
    expect(client.getQueryData(['analytics', 'overview', 'user-a'])).toBeDefined();

    http.get = (async () => profile('user-b')) as typeof http.get;
    await requestAuthSession(client);

    expect(client.getQueryData(['analytics', 'overview', 'user-a'])).toBeUndefined();
    expect(client.getQueryData(['attempts', 'active', 'user-a'])).toBeUndefined();
    // Public catalog data is not viewer specific and stays cached.
    expect(client.getQueryData(['catalog', 'semesters'])).toEqual(['public']);
    expect(account.stored?.id).toBe('user-b');
  });

  test('does not rewrite the cached profile when the server profile is unchanged', async () => {
    const account = memoryAuth(profile('user-a'));
    configureAuthAdapter(account.adapter);
    http.get = (async () => profile('user-a')) as typeof http.get;
    const client = new QueryClient();

    await requestAuthSession(client);
    await requestAuthSession(client);

    // Repeated checks must not emit auth-changed events (and re-render the nav)
    // when nothing changed.
    expect(account.writes).toHaveLength(0);
  });
});

describe('authStatusFor', () => {
  test('never reports an unresolved check as signed out', () => {
    expect(authStatusFor({ data: undefined, isPending: true, isError: false })).toBe(
      'initializing',
    );
    expect(authStatusFor({ data: undefined, isPending: false, isError: true })).toBe('error');
    expect(authStatusFor({ data: null, isPending: false, isError: false })).toBe('unauthenticated');
    expect(authStatusFor({ data: profile('user-a'), isPending: false, isError: false })).toBe(
      'authenticated',
    );
  });
});

describe('auth query keys', () => {
  test('the session entry is part of the auth namespace', () => {
    expect(AUTH_SESSION_QUERY_KEY.slice(0, AUTH_QUERY_KEY.length)).toEqual([...AUTH_QUERY_KEY]);
  });

  test('logout-style clearing removes the session entry', () => {
    const client = new QueryClient();
    client.setQueryData(AUTH_SESSION_QUERY_KEY, profile('user-a'));
    clearUserScopedQueries(client);
    expect(client.getQueryData(AUTH_SESSION_QUERY_KEY)).toBeUndefined();
  });
});
