'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Id } from 'app-shared';
import { useAuthStatus, useMe } from '../auth/auth.hook';
import type { PracticeInput, QuizBlueprintScope } from './quiz.service';
import { quizService } from './quiz.service';
import { practiceQueryKey, QUIZ_QUERY_KEY, quizBlueprintQueryKey } from './quiz-query-keys';

export { QUIZ_QUERY_KEY } from './quiz-query-keys';

export function useQuizBlueprint(scope: QuizBlueprintScope = {}, enabled = true) {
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
    queryKey: quizBlueprintQueryKey(viewer, viewerClass, scope),
    queryFn: ({ signal }) => quizService.getBlueprint(scope, { signal }),
    // `enabled` lets guest callers opt in once a class code is verified; a
    // signed-in student still needs a class on their account.
    enabled: eligible || (!signedIn && enabled),
    // The blueprint is a large aggregate. Mobile navigation remounts pages
    // constantly, and fetching it every time wastes latency and data; reuse it
    // for a minute and let a fresh mount refresh older data. Every filter
    // change still has its own key and therefore its own request.
    staleTime: 1000 * 60,
    refetchOnMount: true,
    refetchOnWindowFocus: false,
  });
}

export function usePractice(input: PracticeInput) {
  // Practice draws from the class bank, so the cache must be scoped like the
  // blueprint: the same filters for another account or class are not the same
  // questions.
  const { data: profile } = useMe();
  const viewer = profile?.id ?? 'anonymous';
  const viewerClass = profile?.classId ?? '';
  return useQuery({
    queryKey: practiceQueryKey(input, viewer, viewerClass),
    queryFn: ({ signal }) => quizService.getPractice(input, { signal }),
    enabled: input.count > 0,
    staleTime: 1000 * 60,
    refetchOnWindowFocus: false,
  });
}

export function useBankStats(subjectId?: Id) {
  const signedIn = useAuthStatus();
  return useQuery({
    queryKey: [...QUIZ_QUERY_KEY, 'admin', 'stats', subjectId],
    queryFn: ({ signal }) => quizService.getBankStats(subjectId, { signal }),
    enabled: signedIn,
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
