import { afterEach, describe, expect, test } from 'bun:test';
import type { StorageAdapter } from '../storage';
import { createWebThemeAdapter, THEME_STORAGE_KEY } from './theme-adapter.web';

function memoryStorage(initial: Record<string, string> = {}): StorageAdapter {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    removeItem: (key) => {
      values.delete(key);
    },
  };
}

interface FakeEnvironment {
  fireMedia: (matches: boolean) => void;
  fireStorage: (key: string | null) => void;
  documentElement: { dataset: Record<string, string>; style: Record<string, string> };
}

function installEnvironment(dark = false): FakeEnvironment {
  const windowListeners = new Map<string, Set<(event: unknown) => void>>();
  const mediaListeners = new Set<(event: unknown) => void>();
  const media = {
    matches: dark,
    media: '(prefers-color-scheme: dark)',
    onchange: null,
    addEventListener: (_type: string, listener: (event: unknown) => void) => {
      mediaListeners.add(listener);
    },
    removeEventListener: (_type: string, listener: (event: unknown) => void) => {
      mediaListeners.delete(listener);
    },
    addListener: (listener: (event: unknown) => void) => mediaListeners.add(listener),
    removeListener: (listener: (event: unknown) => void) => mediaListeners.delete(listener),
    dispatchEvent: () => true,
  };

  const documentElement = { dataset: {}, style: {} } as {
    dataset: Record<string, string>;
    style: Record<string, string>;
  };
  const window = {
    matchMedia: () => media,
    addEventListener: (type: string, listener: (event: unknown) => void) => {
      const set = windowListeners.get(type) ?? new Set();
      set.add(listener);
      windowListeners.set(type, set);
    },
    removeEventListener: (type: string, listener: (event: unknown) => void) => {
      windowListeners.get(type)?.delete(listener);
    },
  };

  globalThis.window = window as unknown as Window & typeof globalThis;
  globalThis.document = { documentElement } as unknown as Document;

  return {
    documentElement,
    fireMedia: (matches) => {
      media.matches = matches;
      for (const listener of mediaListeners) listener({ matches, media: media.media });
    },
    fireStorage: (key) => {
      for (const listener of windowListeners.get('storage') ?? []) listener({ key });
    },
  };
}

const originalWindow = globalThis.window;
const originalDocument = globalThis.document;

afterEach(() => {
  globalThis.window = originalWindow;
  globalThis.document = originalDocument;
});

describe('web theme adapter', () => {
  test('defaults to system/light and keeps the server snapshot stable', () => {
    installEnvironment(false);
    const adapter = createWebThemeAdapter(memoryStorage());

    expect(adapter.getSnapshot()).toEqual({ mode: 'system', resolved: 'light' });
    expect(adapter.getServerSnapshot()).toEqual({ mode: 'system', resolved: 'light' });

    const dark = installEnvironment(true);
    const adapterOnDarkOs = createWebThemeAdapter(memoryStorage());
    expect(adapterOnDarkOs.getSnapshot()).toEqual({ mode: 'system', resolved: 'dark' });
    expect(dark.documentElement.dataset.theme).toBeUndefined();
  });

  test('ignores an unknown stored preference', () => {
    installEnvironment(false);
    const adapter = createWebThemeAdapter(memoryStorage({ [THEME_STORAGE_KEY]: 'sepia' }));

    expect(adapter.getSnapshot()).toEqual({ mode: 'system', resolved: 'light' });
  });

  test('restores a stored explicit preference', () => {
    installEnvironment(false);
    const adapter = createWebThemeAdapter(memoryStorage({ [THEME_STORAGE_KEY]: 'dark' }));

    expect(adapter.getSnapshot()).toEqual({ mode: 'dark', resolved: 'dark' });
  });

  test('setMode persists, resolves, applies and notifies', () => {
    const env = installEnvironment(true);
    const storage = memoryStorage();
    const adapter = createWebThemeAdapter(storage);
    let changes = 0;
    adapter.subscribe(() => {
      changes += 1;
    });

    const snapshot = adapter.setMode('light');

    expect(snapshot).toEqual({ mode: 'light', resolved: 'light' });
    expect(adapter.getSnapshot()).toEqual({ mode: 'light', resolved: 'light' });
    expect(storage.getItem(THEME_STORAGE_KEY)).toBe('light');
    expect(env.documentElement.dataset.theme).toBe('light');
    expect(env.documentElement.style.colorScheme).toBe('light');
    expect(changes).toBe(1);
  });

  test('system mode follows the OS preference and live changes', () => {
    const env = installEnvironment(false);
    const adapter = createWebThemeAdapter(memoryStorage());
    adapter.setMode('system');
    let changes = 0;
    adapter.subscribe(() => {
      changes += 1;
    });

    env.fireMedia(true);
    expect(adapter.getSnapshot()).toEqual({ mode: 'system', resolved: 'dark' });
    expect(env.documentElement.dataset.theme).toBe('dark');
    expect(changes).toBe(1);

    env.fireMedia(false);
    expect(adapter.getSnapshot()).toEqual({ mode: 'system', resolved: 'light' });
    expect(changes).toBe(2);
  });

  test('an explicit mode ignores OS changes', () => {
    const env = installEnvironment(false);
    const adapter = createWebThemeAdapter(memoryStorage());
    adapter.setMode('light');
    let changes = 0;
    adapter.subscribe(() => {
      changes += 1;
    });

    env.fireMedia(true);

    expect(adapter.getSnapshot()).toEqual({ mode: 'light', resolved: 'light' });
    expect(changes).toBe(0);
  });

  test('syncs a preference changed in another tab', () => {
    const env = installEnvironment(false);
    const storage = memoryStorage();
    const adapter = createWebThemeAdapter(storage);
    adapter.getSnapshot();
    let changes = 0;
    adapter.subscribe(() => {
      changes += 1;
    });

    storage.setItem(THEME_STORAGE_KEY, 'dark');
    env.fireStorage(THEME_STORAGE_KEY);

    expect(adapter.getSnapshot()).toEqual({ mode: 'dark', resolved: 'dark' });
    expect(env.documentElement.dataset.theme).toBe('dark');
    expect(changes).toBe(1);

    storage.removeItem(THEME_STORAGE_KEY);
    env.fireStorage(THEME_STORAGE_KEY);
    expect(adapter.getSnapshot()).toEqual({ mode: 'system', resolved: 'light' });
  });

  test('ignores storage events for other keys', () => {
    const env = installEnvironment(false);
    const storage = memoryStorage();
    const adapter = createWebThemeAdapter(storage);
    adapter.getSnapshot();

    storage.setItem(THEME_STORAGE_KEY, 'dark');
    env.fireStorage('some-other-key');

    expect(adapter.getSnapshot()).toEqual({ mode: 'system', resolved: 'light' });
  });

  test('applying does nothing without a document and subscribing applies the theme', () => {
    installEnvironment(false);
    const adapter = createWebThemeAdapter(memoryStorage({ [THEME_STORAGE_KEY]: 'dark' }));

    globalThis.document = undefined as unknown as Document;
    expect(() => adapter.apply()).not.toThrow();

    const env = installEnvironment(false);
    const unsubscribe = adapter.subscribe(() => {});
    expect(env.documentElement.dataset.theme).toBe('dark');
    unsubscribe();
  });
});
