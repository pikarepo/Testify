'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PracticeInput } from './quiz.service';
import { quizService } from './quiz.service';

export const QUIZ_QUERY_KEY = ['quiz'] as const;

export function useQuizBlueprint(scope: { subjectId?: string; chapterId?: string; midtermId?: string } = {}) {
  return useQuery({
    queryKey: [...QUIZ_QUERY_KEY, 'blueprint', scope.subjectId, scope.chapterId, scope.midtermId],
    queryFn: () => quizService.getBlueprint(scope),
    // Mirrors the backend's `Cache-Control: public, max-age=300`.
    staleTime: 1000 * 60 * 5,
  });
}

export function usePractice(input: PracticeInput) {
  return useQuery({
    queryKey: [...QUIZ_QUERY_KEY, 'practice', input],
    queryFn: () => quizService.getPractice(input),
    enabled: input.count > 0,
    staleTime: 1000 * 60,
    refetchOnWindowFocus: false,
  });
}

export function useBankStats(subjectId?: string) {
  return useQuery({
    queryKey: [...QUIZ_QUERY_KEY, 'admin', 'stats', subjectId],
    queryFn: () => quizService.getBankStats(subjectId),
    staleTime: 1000 * 60,
  });
}

export function useStartPractice() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: PracticeInput) => quizService.getPractice(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [...QUIZ_QUERY_KEY, 'practice'] });
    },
  });
}
