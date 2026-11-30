import {
  SaveProgressDTOSchema,
  SubmitAttemptDTOSchema,
  type SaveProgressDTO,
  type SubmitAttemptDTO,
} from 'app-shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PROGRESS_QUERY_KEY } from '../analytics/analytics.hook';
import { useAuthStatus, useViewerId, viewerQueryKey } from '../auth/auth.hook';
import {
  attemptService,
  parseStartAttemptInput,
  type StartedAttempt,
  type StartAttemptInput,
} from './attempt.service';

export const ATTEMPT_QUERY_KEY = ['attempts'] as const;

export function useStartAttempt() {
  const queryClient = useQueryClient();
  const viewer = useViewerId();
  return useMutation({
    mutationFn: (input: StartAttemptInput) =>
      attemptService.start(parseStartAttemptInput(input)),
    onSuccess: (result) => {
      queryClient.setQueryData(
        viewerQueryKey(ATTEMPT_QUERY_KEY, viewer, 'active'),
        result,
      );
      queryClient.invalidateQueries({ queryKey: [...ATTEMPT_QUERY_KEY, 'my'] });
    },
  });
}

export function useActiveAttempt() {
  const signedIn = useAuthStatus();
  const viewer = useViewerId();
  return useQuery({
    queryKey: viewerQueryKey(ATTEMPT_QUERY_KEY, viewer, 'active'),
    queryFn: () => attemptService.getActive(),
    enabled: signedIn,
    // Backend marks attempt routes `no-store`; keep a short client-side TTL so
    // we stay current without hitting /attempts/active on every mount/focus.
    staleTime: 1000 * 15,
    refetchOnWindowFocus: false,
  });
}

export function useSaveProgress() {
  const queryClient = useQueryClient();
  const viewer = useViewerId();
  return useMutation({
    mutationFn: (input: { attemptId: string; dto: SaveProgressDTO }) =>
      attemptService.saveProgress(
        input.attemptId,
        SaveProgressDTOSchema.parse(input.dto),
      ),
    onSuccess: (_result, input) => {
      // Autosave is frequent: patch the cached draft instead of refetching.
      // Written answers are part of the draft, so keep `answerText` intact.
      queryClient.setQueryData<StartedAttempt | null>(
        viewerQueryKey(ATTEMPT_QUERY_KEY, viewer, 'active'),
        (current) =>
          current && current.id === input.attemptId
            ? {
                ...current,
                // Keep written answers in the cached draft; `answerText` must
                // survive autosave so resuming does not lose a response.
                draftAnswers: input.dto.answers.map((answer) => ({
                  questionId: answer.questionId,
                  selectedOption: answer.selectedOption ?? null,
                  timeSpentSeconds: answer.timeSpentSeconds,
                  answerText: answer.answerText ?? null,
                })),
              }
            : current,
      );
    },
  });
}

export function useAbandonAttempt() {
  const queryClient = useQueryClient();
  const viewer = useViewerId();
  return useMutation({
    mutationFn: (attemptId: string) => attemptService.abandon(attemptId),
    onSuccess: () => {
      queryClient.setQueryData(
        viewerQueryKey(ATTEMPT_QUERY_KEY, viewer, 'active'),
        null,
      );
      queryClient.invalidateQueries({ queryKey: [...ATTEMPT_QUERY_KEY, 'my'] });
      queryClient.invalidateQueries({ queryKey: ['analytics'] });
      queryClient.invalidateQueries({ queryKey: PROGRESS_QUERY_KEY });
    },
  });
}

export function useSubmitAttempt() {
  const queryClient = useQueryClient();
  const viewer = useViewerId();
  return useMutation({
    mutationFn: (input: { attemptId: string; dto: SubmitAttemptDTO }) =>
      attemptService.submit(input.attemptId, SubmitAttemptDTOSchema.parse(input.dto)),
    onSuccess: (_result, input) => {
      queryClient.setQueryData(
        viewerQueryKey(ATTEMPT_QUERY_KEY, viewer, 'active'),
        null,
      );
      queryClient.invalidateQueries({
        queryKey: viewerQueryKey(ATTEMPT_QUERY_KEY, viewer, 'detail', input.attemptId),
      });
      queryClient.invalidateQueries({ queryKey: [...ATTEMPT_QUERY_KEY, 'my'] });
      // Instructor reports and progress are derived from responses, so submitted
      // answers must invalidate those views as well.
      queryClient.invalidateQueries({ queryKey: ['analytics'] });
      queryClient.invalidateQueries({ queryKey: PROGRESS_QUERY_KEY });
    },
  });
}

export function useMyAttempts(midtermId?: string) {
  const signedIn = useAuthStatus();
  const viewer = useViewerId();
  return useQuery({
    queryKey: viewerQueryKey(ATTEMPT_QUERY_KEY, viewer, 'my', midtermId ?? ''),
    queryFn: () => attemptService.listMine(midtermId),
    enabled: signedIn,
    staleTime: 1000 * 30,
  });
}

export function useAttemptDetail(attemptId: string) {
  const signedIn = useAuthStatus();
  const viewer = useViewerId();
  return useQuery({
    queryKey: viewerQueryKey(ATTEMPT_QUERY_KEY, viewer, 'detail', attemptId),
    queryFn: () => attemptService.getById(attemptId),
    enabled: signedIn && Boolean(attemptId),
    staleTime: 1000 * 60,
  });
}
