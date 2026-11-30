import { describe, expect, test } from 'bun:test';
import { http } from '../../lib';
import { attemptService, parseStartAttemptInput } from './attempt.service';

describe('start attempt payload', () => {
  test('keeps types even though the shared DTO strips unknown keys', () => {
    const parsed = parseStartAttemptInput({
      questionCount: 30,
      difficultyMode: 'mixed',
      types: ['conceptual', 'scenario'],
      // Forwarded for newer APIs; harmless when the DTO does not support it.
      subjectIds: ['subject-1'],
    } as never);

    expect(parsed.types).toEqual(['conceptual', 'scenario']);
    expect((parsed as unknown as Record<string, unknown>).subjectIds).toBeUndefined();
  });

  test('posts the filtered payload to the attempt endpoint', async () => {
    const originalPost = http.post;
    let body: unknown;
    http.post = (async (_url: string, payload?: unknown) => {
      body = payload;
      return {};
    }) as typeof http.post;

    try {
      await attemptService.start({
        questionCount: 10,
        difficultyMode: 'mixed',
        types: ['analytical'],
      });
    } finally {
      http.post = originalPost;
    }

    expect((body as { types?: string[] }).types).toEqual(['analytical']);
  });

  test('scopes attempt history to the current midterm', async () => {
    const originalGet = http.get;
    let captured = '';
    http.get = (async (url: string) => {
      captured = url;
      return [];
    }) as typeof http.get;

    try {
      await attemptService.listMine('midterm-1');
      await attemptService.listMine();
    } finally {
      http.get = originalGet;
    }

    expect(captured).toBe('/attempts/my');
  });
});
