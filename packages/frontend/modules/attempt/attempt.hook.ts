import {
  SaveProgressDTOSchema,
  StartAttemptDTOSchema,
  SubmitAttemptDTOSchema,
  type SaveProgressDTO,
  type StartAttemptDTO,
  type SubmitAttemptDTO,
} from 'app-shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuthStatus } from '../auth/auth.hook';
import { attemptService, type StartedAttempt } from './attempt.service';

export const ATTEMPT_QUERY_KEY = ['attempts'] as const;

export function useStartAttempt() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (dto: StartAttemptDTO) =>
      attemptService.start(StartAttemptDTOSchema.parse(dto)),
    onSuccess: (result) => {
      queryClient.setQueryData([...ATTEMPT_QUERY_KEY, 'active'], result);
      queryClient.invalidateQueries({ queryKey: [...ATTEMPT_QUERY_KEY, 'my'] });
    },
  });
}

export function useActiveAttempt() {
  const signedIn = useAuthStatus();
  return useQuery({
    queryKey: [...ATTEMPT_QUERY_KEY, 'active'],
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
  return useMutation({
    mutationFn: (input: { attemptId: string; dto: SaveProgressDTO }) =>
      attemptService.saveProgress(
        input.attemptId,
        SaveProgressDTOSchema.parse(input.dto),
      ),
    onSuccess: (_result, input) => {
      // Autosave is frequent: patch the cached draft instead of refetching.
      queryClient.setQueryData<StartedAttempt | null>(
        [...ATTEMPT_QUERY_KEY, 'active'],
        (current) =>
          current && current.id === input.attemptId
            ? { ...current, draftAnswers: input.dto.answers }
            : current,
      );
    },
  });
}

export function useAbandonAttempt() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (attemptId: string) => attemptService.abandon(attemptId),
    onSuccess: () => {
      queryClient.setQueryData([...ATTEMPT_QUERY_KEY, 'active'], null);
      queryClient.invalidateQueries({ queryKey: [...ATTEMPT_QUERY_KEY, 'my'] });
      queryClient.invalidateQueries({ queryKey: ['analytics'] });
    },
  });
}

export function useSubmitAttempt() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { attemptId: string; dto: SubmitAttemptDTO }) =>
      attemptService.submit(input.attemptId, SubmitAttemptDTOSchema.parse(input.dto)),
    onSuccess: (_result, input) => {
      queryClient.setQueryData([...ATTEMPT_QUERY_KEY, 'active'], null);
      queryClient.invalidateQueries({
        queryKey: [...ATTEMPT_QUERY_KEY, 'detail', input.attemptId],
      });
      queryClient.invalidateQueries({ queryKey: [...ATTEMPT_QUERY_KEY, 'my'] });
      // Instructor reports are derived from responses, so submitted answers
      // must invalidate the admin views as well.
      queryClient.invalidateQueries({ queryKey: ['analytics'] });
    },
  });
}

export function useMyAttempts() {
  const signedIn = useAuthStatus();
  return useQuery({
    queryKey: [...ATTEMPT_QUERY_KEY, 'my'],
    queryFn: () => attemptService.listMine(),
    enabled: signedIn,
    staleTime: 1000 * 30,
  });
}

export function useAttemptDetail(attemptId: string) {
  const signedIn = useAuthStatus();
  return useQuery({
    queryKey: [...ATTEMPT_QUERY_KEY, 'detail', attemptId],
    queryFn: () => attemptService.getById(attemptId),
    enabled: signedIn && Boolean(attemptId),
    staleTime: 1000 * 60,
  });
}
