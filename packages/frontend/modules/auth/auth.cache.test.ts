import { describe, expect, test } from 'bun:test';
import { QueryClient } from '@tanstack/react-query';
import { clearUserScopedQueries, viewerQueryKey } from './auth.hook';

function seededClient() {
  const client = new QueryClient();
  const keys = {
    me: ['auth', 'me'],
    users: ['auth', 'users'],
    quiz: ['quiz', 'blueprint', 'student-a'],
    analytics: ['analytics', 'overview', 'student-a'],
    progress: ['analytics', 'progress', 'me', { midtermId: '' }, 'student-a'],
    attemptActive: ['attempts', 'active', 'student-a'],
    attemptMy: ['attempts', 'my', 'midterm-1', 'student-a'],
    myAssignments: ['catalog', 'assignments', 'mine', 'all'],
    assignments: ['catalog', 'assignments'],
    blocked: ['catalog', 'blocked'],
    settings: ['admin', 'settings'],
    semesters: ['catalog', 'semesters'],
    chapters: ['catalog', 'chapters', 'all'],
    theme: ['theme', 'mode'],
  } as const;
  for (const [name, key] of Object.entries(keys)) {
    client.setQueryData([...key], name);
  }
  return { client, keys };
}

describe('clearUserScopedQueries', () => {
  test('removes every viewer-scoped namespace but keeps public caches', () => {
    const { client, keys } = seededClient();

    clearUserScopedQueries(client);

    for (const name of [
      'me',
      'users',
      'quiz',
      'analytics',
      'progress',
      'attemptActive',
      'attemptMy',
      'myAssignments',
      'assignments',
      'blocked',
      'settings',
    ] as const) {
      expect(client.getQueryData([...keys[name]])).toBeUndefined();
    }
    expect(client.getQueryData([...keys.semesters])).toBe('semesters');
    expect(client.getQueryData([...keys.chapters])).toBe('chapters');
    expect(client.getQueryData([...keys.theme])).toBe('theme');
  });

  test('can preserve the freshly seeded profile during login/refresh', () => {
    const { client, keys } = seededClient();

    clearUserScopedQueries(client, { preserveCurrentProfile: true });

    expect(client.getQueryData([...keys.me])).toBe('me');
    expect(client.getQueryData([...keys.users])).toBeUndefined();
    expect(client.getQueryData([...keys.analytics])).toBeUndefined();
    expect(client.getQueryData([...keys.attemptActive])).toBeUndefined();
  });
});

describe('viewerQueryKey', () => {
  test('scopes keys to the authenticated viewer', () => {
    const first = viewerQueryKey(['attempts'], 'student-a', 'active');
    const second = viewerQueryKey(['attempts'], 'student-b', 'active');

    expect(first).toEqual(['attempts', 'active', 'student-a']);
    expect(second).toEqual(['attempts', 'active', 'student-b']);

    const client = new QueryClient();
    client.setQueryData(first, 'private draft');
    expect(client.getQueryData(second)).toBeUndefined();
  });

  test('keeps namespace prefix invalidations working', async () => {
    const client = new QueryClient();
    client.setQueryData(viewerQueryKey(['attempts'], 'student-a', 'my', ''), 1);
    client.setQueryData(viewerQueryKey(['attempts'], 'student-b', 'my', ''), 2);

    await client.invalidateQueries({ queryKey: ['attempts', 'my'] });

    const invalidated = client
      .getQueryCache()
      .findAll({ queryKey: ['attempts', 'my'] })
      .map((query) => query.state.isInvalidated);
    expect(invalidated).toEqual([true, true]);
  });
});
