import { describe, expect, test } from 'bun:test';
import type { AuthAdapter } from './auth-adapter.interface';
import { authAdapter, configureAuthAdapter } from './auth-adapter.registry';

function adapter(overrides: Partial<AuthAdapter> = {}): AuthAdapter {
  return {
    isSignedIn: () => false,
    getProfile: async () => null,
    setSession: async () => {},
    updateProfile: async () => {},
    clear: async () => {},
    ...overrides,
  };
}

describe('authAdapter facade', () => {
  test('forwards the native bearer token to the HTTP client', async () => {
    configureAuthAdapter(adapter({ getAccessToken: async () => 'session-token' }));

    // The HTTP client reads this optional method off the facade; without the
    // forward, mobile requests silently go out unauthenticated.
    expect(await authAdapter.getAccessToken?.()).toBe('session-token');
  });

  test('reports no token when the active adapter does not store one', async () => {
    configureAuthAdapter(adapter());

    expect(await authAdapter.getAccessToken?.()).toBeNull();
  });

  test('forwards session, profile and clear calls to the active adapter', async () => {
    const calls: string[] = [];
    const profile = {
      id: 'student-1',
      email: 'student@example.com',
      fullName: 'Student',
      role: 'student' as const,
      createdAt: new Date(0).toISOString(),
      classId: null,
      semesterId: null,
    };
    configureAuthAdapter(
      adapter({
        isSignedIn: () => true,
        getProfile: async () => profile,
        setSession: async () => {
          calls.push('setSession');
        },
        updateProfile: async () => {
          calls.push('updateProfile');
        },
        clear: async () => {
          calls.push('clear');
        },
      }),
    );

    expect(authAdapter.isSignedIn()).toBe(true);
    expect(await authAdapter.getProfile()).toEqual(profile);
    await authAdapter.setSession({ profile, accessToken: 'token' });
    await authAdapter.updateProfile(profile);
    await authAdapter.clear();
    expect(calls).toEqual(['setSession', 'updateProfile', 'clear']);
  });
});
