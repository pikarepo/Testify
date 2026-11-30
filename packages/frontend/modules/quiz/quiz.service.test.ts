import { describe, expect, test } from 'bun:test';
import { http } from '../../lib';
import { quizService } from './quiz.service';

describe('quiz request serialization', () => {
  test('practice sends selected styles as the canonical types CSV', async () => {
    const originalGet = http.get;
    let captured = '';
    http.get = (async (url: string) => {
      captured = url;
      return { count: 0, questions: [] };
    }) as typeof http.get;

    try {
      await quizService.getPractice({
        count: 10,
        subjectId: 'subject-1',
        questionKinds: ['mcq'],
        types: ['conceptual', 'scenario'],
        difficultyMode: 'easy',
      });
    } finally {
      http.get = originalGet;
    }

    const params = new URLSearchParams(captured.split('?')[1]);
    expect(captured.startsWith('/quiz/practice?')).toBe(true);
    expect(params.get('types')).toBe('conceptual,scenario');
    expect(params.get('questionKinds')).toBe('mcq');
  });

  test('pairs answer formats with canonical styles, including direct', async () => {
    const originalGet = http.get;
    const urls: string[] = [];
    http.get = (async (url: string) => {
      urls.push(url);
      return {};
    }) as typeof http.get;

    try {
      await quizService.getBlueprint({
        questionKinds: ['mcq', 'short_answer'],
        types: ['direct', 'analytical'],
      });
      await quizService.getPractice({
        count: 30,
        questionKinds: ['mcq'],
        types: ['direct'],
      });
    } finally {
      http.get = originalGet;
    }

    const blueprint = new URLSearchParams(urls[0].split('?')[1]);
    const practice = new URLSearchParams(urls[1].split('?')[1]);
    expect(blueprint.get('questionKinds')).toBe('mcq,short_answer');
    expect(blueprint.get('types')).toBe('direct,analytical');
    expect(practice.get('questionKinds')).toBe('mcq');
    expect(practice.get('types')).toBe('direct');
  });

  test('blueprint forwards types and omits empty selections', async () => {
    const originalGet = http.get;
    const urls: string[] = [];
    http.get = (async (url: string) => {
      urls.push(url);
      return {};
    }) as typeof http.get;

    try {
      await quizService.getBlueprint({ types: ['analytical'] });
      await quizService.getBlueprint({ types: [] });
    } finally {
      http.get = originalGet;
    }

    expect(new URLSearchParams(urls[0].split('?')[1]).get('types')).toBe('analytical');
    expect(urls[1]).toBe('/quiz/blueprint');
  });
});
