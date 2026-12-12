import { afterEach, describe, expect, test } from 'bun:test';
import { createNamespacedStorageAdapter } from './storage-adapter.namespaced';
import { configureStorageAdapter, storageAdapter } from './storage-adapter.registry';
import { createWebStorageAdapter } from './storage-adapter.web';

function memoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => {
      values.delete(key);
    },
    setItem: (key, value) => {
      values.set(key, String(value));
    },
  };
}

const originalWindow = globalThis.window;

afterEach(() => {
  globalThis.window = originalWindow;
  configureStorageAdapter(createWebStorageAdapter(memoryStorage()));
});

describe('web storage adapter', () => {
  test('round-trips values through the provided storage', () => {
    const adapter = createWebStorageAdapter(memoryStorage());

    expect(adapter.getItem('missing')).toBeNull();
    adapter.setItem('theme', 'dark');
    expect(adapter.getItem('theme')).toBe('dark');
    adapter.removeItem('theme');
    expect(adapter.getItem('theme')).toBeNull();
  });

  test('resolves localStorage lazily from the window', () => {
    const storage = memoryStorage();
    globalThis.window = { localStorage: storage } as unknown as Window & typeof globalThis;
    const adapter = createWebStorageAdapter();

    adapter.setItem('key', 'value');
    expect(storage.getItem('key')).toBe('value');
  });

  test('does not throw when the storage refuses writes or reads', () => {
    const storage = memoryStorage();
    storage.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    storage.getItem = () => {
      throw new Error('SecurityError');
    };
    storage.removeItem = () => {
      throw new Error('SecurityError');
    };

    const adapter = createWebStorageAdapter(storage);

    expect(() => adapter.setItem('key', 'value')).not.toThrow();
    expect(adapter.getItem('key')).toBeNull();
    expect(() => adapter.removeItem('key')).not.toThrow();
  });

  test('is inert during SSR when no window exists', () => {
    globalThis.window = undefined as unknown as Window & typeof globalThis;
    const adapter = createWebStorageAdapter();

    expect(adapter.getItem('key')).toBeNull();
    expect(() => adapter.setItem('key', 'value')).not.toThrow();
  });
});

describe('namespaced storage adapter', () => {
  test('prefixes reads, writes and removals without touching raw keys', () => {
    const raw = memoryStorage();
    const namespaced = createNamespacedStorageAdapter(createWebStorageAdapter(raw), 'physics');

    namespaced.setItem('theme', 'dark');

    expect(raw.getItem('physics:theme')).toBe('dark');
    expect(raw.getItem('theme')).toBeNull();
    expect(namespaced.getItem('theme')).toBe('dark');

    namespaced.removeItem('theme');
    expect(raw.getItem('physics:theme')).toBeNull();
  });

  test('keeps two namespaces isolated', () => {
    const raw = createWebStorageAdapter(memoryStorage());
    const physics = createNamespacedStorageAdapter(raw, 'physics');
    const chemistry = createNamespacedStorageAdapter(raw, 'chemistry');

    physics.setItem('theme', 'dark');

    expect(chemistry.getItem('theme')).toBeNull();
  });
});

describe('storage registry', () => {
  test('forwards to the configured adapter', () => {
    const raw = memoryStorage();
    configureStorageAdapter(createWebStorageAdapter(raw));

    storageAdapter.setItem('session', 'abc');
    expect(raw.getItem('session')).toBe('abc');
    expect(storageAdapter.getItem('session')).toBe('abc');

    storageAdapter.removeItem('session');
    expect(storageAdapter.getItem('session')).toBeNull();
  });
});
