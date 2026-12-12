import { afterEach, describe, expect, test } from 'bun:test';
import type { ProfileSnapshot } from 'app-domain';
import type { StorageAdapter } from '../storage';
import { AUTH_CHANGED_EVENT, createWebAuthAdapter, subscribeAuthChanged } from './auth-adapter.web';

function memoryStorage(): StorageAdapter & { raw: Map<string, string> } {
  const raw = new Map<string, string>();
  return {
    raw,
    getItem: (key) => raw.get(key) ?? null,
    setItem: (key, value) => {
      raw.set(key, value);
    },
    removeItem: (key) => {
      raw.delete(key);
    },
  };
}

function fakeWindow() {
  const listeners = new Map<string, Set<(event: unknown) => void>>();
  return {
    addEventListener: (type: string, listener: (event: unknown) => void) => {
      const set = listeners.get(type) ?? new Set();
      set.add(listener);
      listeners.set(type, set);
    },
    removeEventListener: (type: string, listener: (event: unknown) => void) => {
      listeners.get(type)?.delete(listener);
    },
    dispatchEvent: (event: Event) => {
      for (const listener of listeners.get(event.type) ?? []) listener(event);
      return true;
    },
    fireStorage: (key: string | null) => {
      for (const listener of listeners.get('storage') ?? []) listener({ key });
    },
  };
}

const originalWindow = globalThis.window;

afterEach(() => {
  globalThis.window = originalWindow;
});

function profile(id = 'user-1', role: 'student' | 'admin' = 'student'): ProfileSnapshot {
  return {
    id,
    email: `${id}@example.com`,
    fullName: 'Test User',
    role,
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

function setup() {
  const win = fakeWindow();
  globalThis.window = win as unknown as Window & typeof globalThis;
  const storage = memoryStorage();
  const adapter = createWebAuthAdapter('auth-profile', storage);
  return { win, storage, adapter };
}

describe('web auth adapter', () => {
  test('starts signed out and ignores malformed cached profiles', () => {
    const { storage, adapter } = setup();

    expect(adapter.isSignedIn()).toBe(false);

    storage.setItem('auth-profile', '{not json');
    expect(createWebAuthAdapter('auth-profile', storage).isSignedIn()).toBe(false);

    storage.setItem(
      'auth-profile',
      JSON.stringify({ profile: { id: 'x', email: 'x@example.com', role: 'teacher' } }),
    );
    expect(createWebAuthAdapter('auth-profile', storage).isSignedIn()).toBe(false);
  });

  test('persists the profile and notifies both auth channels on sign-in', async () => {
    const { win, storage, adapter } = setup();
    let changes = 0;
    let windowEvents = 0;
    const unsubscribe = subscribeAuthChanged(() => {
      changes += 1;
    });
    win.addEventListener(AUTH_CHANGED_EVENT, () => {
      windowEvents += 1;
    });

    try {
      await adapter.setSession({ profile: profile() });

      expect(adapter.isSignedIn()).toBe(true);
      expect(await adapter.getProfile()).toEqual(profile());
      expect(storage.getItem('auth-profile')).toBe(JSON.stringify({ profile: profile() }));
      expect(changes).toBe(1);
      expect(windowEvents).toBe(1);
    } finally {
      unsubscribe();
    }
  });

  test('updates an existing profile and emits again', async () => {
    const { adapter } = setup();
    await adapter.setSession({ profile: profile() });
    let changes = 0;
    const unsubscribe = subscribeAuthChanged(() => {
      changes += 1;
    });

    try {
      await adapter.updateProfile(profile('user-1', 'admin'));

      expect((await adapter.getProfile())?.role).toBe('admin');
      expect(changes).toBe(1);
    } finally {
      unsubscribe();
    }
  });

  test('clear removes the cached profile and emits', async () => {
    const { storage, adapter } = setup();
    await adapter.setSession({ profile: profile() });
    let changes = 0;
    const unsubscribe = subscribeAuthChanged(() => {
      changes += 1;
    });

    try {
      await adapter.clear();

      expect(adapter.isSignedIn()).toBe(false);
      expect(await adapter.getProfile()).toBeNull();
      expect(storage.getItem('auth-profile')).toBeNull();
      expect(changes).toBe(1);
    } finally {
      unsubscribe();
    }
  });

  test('re-reads the profile when another tab changes storage', async () => {
    const { win, storage, adapter } = setup();
    expect(adapter.isSignedIn()).toBe(false);

    storage.setItem('auth-profile', JSON.stringify({ profile: profile('user-2') }));
    win.fireStorage('auth-profile');

    expect((await adapter.getProfile())?.id).toBe('user-2');

    storage.removeItem('auth-profile');
    win.fireStorage(null);
    expect(adapter.isSignedIn()).toBe(false);
  });

  test('ignores storage events for unrelated keys', async () => {
    const { win, adapter } = setup();
    expect(adapter.isSignedIn()).toBe(false);

    win.fireStorage('some-other-key');
    expect(adapter.isSignedIn()).toBe(false);
  });

  test('unsubscribing stops auth notifications', async () => {
    const { adapter } = setup();
    let changes = 0;
    const unsubscribe = subscribeAuthChanged(() => {
      changes += 1;
    });
    unsubscribe();

    await adapter.setSession({ profile: profile() });

    expect(changes).toBe(0);
  });
});
