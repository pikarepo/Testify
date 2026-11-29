'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuthStatus, useMe } from '../auth/auth.hook';
import type { PracticeInput } from './quiz.service';
import { quizService } from './quiz.service';

export const QUIZ_QUERY_KEY = ['quiz'] as const;

export function useQuizBlueprint(scope: { subjectId?: string; chapterId?: string; midtermId?: string } = {}) {
  // The blueprint is scoped by the signed-in profile's class, so the cache key
  // must include the profile. Without this, an admin's or another student's
  // blueprint is reused after signing in as a different user.
  const signedIn = useAuthStatus();
  const { data: profile } = useMe();
  const viewer = profile?.id ?? 'anonymous';
  const viewerClass = profile?.classId ?? '';
  // The API requires a session and, for students, an enrolled class. Skipping
  // the request avoids a guaranteed 401/403 and a loading state that can never
  // resolve; the pages show a sign-in or class prompt instead.
  const eligible = signedIn && (!profile || profile.role === 'admin' || Boolean(profile.classId));

  return useQuery({
    queryKey: [
      ...QUIZ_QUERY_KEY,
      'blueprint',
      viewer,
      viewerClass,
      scope.subjectId,
      scope.chapterId,
      scope.midtermId,
    ],
    queryFn: () => quizService.getBlueprint(scope),
    enabled: eligible,
    // Refresh on every mount/reload; keep cached data only to avoid a blank
    // frame while the scoped request is in flight.
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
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
