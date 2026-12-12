import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { http } from '../../lib';
import { quizService } from './quiz.service';

const original = { get: http.get };

interface CapturedCall {
  url: string;
  options?: unknown;
}

let calls: CapturedCall[] = [];

beforeEach(() => {
  calls = [];
  http.get = (async (url: string, options?: unknown) => {
    calls.push({ url, options });
    return {};
  }) as typeof http.get;
});

afterEach(() => {
  Object.assign(http, original);
});

function params(url: string): URLSearchParams {
  return new URLSearchParams(url.split('?')[1] ?? '');
}

describe('quiz blueprint serialization', () => {
  test('omits every empty filter', async () => {
    await quizService.getBlueprint();
    await quizService.getBlueprint({ topicIds: [], questionKinds: [], types: [] });

    expect(calls[0]?.url).toBe('/quiz/blueprint');
    expect(calls[1]?.url).toBe('/quiz/blueprint');
  });

  test('serializes scope, styles and difficulty as CSV/single values', async () => {
    await quizService.getBlueprint({
      subjectId: 'subject-1',
      chapterId: 'chapter-1',
      topicIds: ['t1', 't2'],
      midtermId: 'midterm-1',
      questionKinds: ['mcq', 'short_answer'],
      types: ['conceptual', 'scenario'],
      difficultyMode: 'mixed',
    });

    const query = params(calls[0]?.url ?? '');
    expect(calls[0]?.url.startsWith('/quiz/blueprint?')).toBe(true);
    expect(query.get('subjectId')).toBe('subject-1');
    expect(query.get('chapterId')).toBe('chapter-1');
    expect(query.get('topicIds')).toBe('t1,t2');
    expect(query.get('midtermId')).toBe('midterm-1');
    expect(query.get('questionKinds')).toBe('mcq,short_answer');
    expect(query.get('types')).toBe('conceptual,scenario');
    expect(query.get('difficultyMode')).toBe('mixed');
  });

  test('forwards the caller signal', async () => {
    const controller = new AbortController();
    await quizService.getBlueprint({}, { signal: controller.signal });

    expect(calls[0]?.options).toEqual({ signal: controller.signal });
  });
});

describe('quiz practice serialization', () => {
  test('always sends the count and omits absent filters', async () => {
    await quizService.getPractice({ count: 10 });

    expect(calls[0]?.url).toBe('/quiz/practice?count=10');
  });

  test('sends every populated filter in its wire format', async () => {
    await quizService.getPractice({
      count: 5,
      categoryIds: ['c1', 'c2'],
      subjectId: 'subject-1',
      chapterId: 'chapter-1',
      topicIds: ['t1'],
      midtermId: 'midterm-1',
      questionKinds: ['mcq'],
      types: ['direct', 'analytical'],
      difficultyMode: 'difficult',
    });

    const query = params(calls[0]?.url ?? '');
    expect(query.get('count')).toBe('5');
    expect(query.get('categories')).toBe('c1,c2');
    expect(query.get('subjectId')).toBe('subject-1');
    expect(query.get('chapterId')).toBe('chapter-1');
    expect(query.get('topicIds')).toBe('t1');
    expect(query.get('midtermId')).toBe('midterm-1');
    expect(query.get('questionKinds')).toBe('mcq');
    expect(query.get('types')).toBe('direct,analytical');
    expect(query.get('difficultyMode')).toBe('difficult');
  });
});

describe('quiz bank stats', () => {
  test('scopes stats by subject only when provided', async () => {
    await quizService.getBankStats('subject-1');
    await quizService.getBankStats();

    expect(calls[0]?.url).toBe('/quiz/admin/stats?subjectId=subject-1');
    expect(calls[1]?.url).toBe('/quiz/admin/stats');
  });
});
