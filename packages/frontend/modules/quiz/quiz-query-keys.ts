import type { PracticeInput, QuizBlueprintScope } from './quiz.service';

export const QUIZ_QUERY_KEY = ['quiz'] as const;

/**
 * Hook cache keys must include every filter that changes the request. Keeping
 * the builders pure makes the `questionKinds`/`types` contract testable without
 * rendering React hooks.
 */
export function quizBlueprintQueryKey(
  viewer: string,
  viewerClass: string,
  scope: QuizBlueprintScope = {},
) {
  return [
    ...QUIZ_QUERY_KEY,
    'blueprint',
    viewer,
    viewerClass,
    scope.subjectId,
    scope.chapterId,
    scope.topicIds?.join(','),
    scope.midtermId,
    scope.questionKinds?.join(','),
    scope.types?.join(','),
    scope.difficultyMode,
  ] as const;
}

export function practiceQueryKey(input: PracticeInput, viewer = 'anonymous', viewerClass = '') {
  return [
    ...QUIZ_QUERY_KEY,
    'practice',
    viewer,
    viewerClass,
    {
      count: input.count,
      categoryIds: input.categoryIds?.join(','),
      topicIds: input.topicIds?.join(','),
      subjectId: input.subjectId,
      chapterId: input.chapterId,
      midtermId: input.midtermId,
      questionKinds: input.questionKinds?.join(','),
      types: input.types?.join(','),
      difficultyMode: input.difficultyMode,
    },
  ] as const;
}
