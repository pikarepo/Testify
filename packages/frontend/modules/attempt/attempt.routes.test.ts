import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { http } from '../../lib';
import { attemptService } from './attempt.service';

const original = {
  get: http.get,
  post: http.post,
  put: http.put,
};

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
    return null;
  }) as typeof http.get;
  http.post = (async (url: string, body?: unknown) => {
    calls.push({ method: 'POST', url, body });
    return {};
  }) as typeof http.post;
  http.put = (async (url: string, body?: unknown) => {
    calls.push({ method: 'PUT', url, body });
    return {};
  }) as typeof http.put;
});

afterEach(() => {
  Object.assign(http, original);
});

describe('attempt service routes', () => {
  test('starts an attempt', async () => {
    await attemptService.start({ questionCount: 20, difficultyMode: 'mixed' } as never);

    expect(calls[0]).toMatchObject({ method: 'POST', url: '/attempts' });
    expect(calls[0]?.body).toMatchObject({ questionCount: 20 });
  });

  test('reads the active attempt with the caller signal', async () => {
    const controller = new AbortController();
    await attemptService.getActive({ signal: controller.signal });

    expect(calls[0]).toEqual({
      method: 'GET',
      url: '/attempts/active',
      options: { signal: controller.signal },
    });
  });

  test('autosaves progress with PUT and an encoded id', async () => {
    const dto = { answers: [] };
    await attemptService.saveProgress('attempt/1', dto);

    expect(calls[0]).toEqual({
      method: 'PUT',
      url: '/attempts/attempt%2F1/progress',
      body: dto,
    });
  });

  test('abandons with an explicit empty body so the request is a POST', async () => {
    await attemptService.abandon('attempt-1');

    expect(calls[0]).toEqual({
      method: 'POST',
      url: '/attempts/attempt-1/abandon',
      body: {},
    });
  });

  test('submits answers and reads one attempt', async () => {
    const dto = { answers: [{ questionId: 'q1', selectedOption: 0, timeSpentSeconds: 5 }] };
    await attemptService.submit('attempt-1', dto as never);
    await attemptService.getById('attempt/1');

    expect(calls[0]).toMatchObject({
      method: 'POST',
      url: '/attempts/attempt-1/submit',
      body: dto,
    });
    expect(calls[1]).toMatchObject({ method: 'GET', url: '/attempts/attempt%2F1' });
  });

  test('scopes the student attempt list by midterm when present', async () => {
    await attemptService.listMine('mid term/1');
    await attemptService.listMine();

    expect(calls[0]?.url).toBe('/attempts/my?midtermId=mid%20term%2F1');
    expect(calls[1]?.url).toBe('/attempts/my');
  });
});
