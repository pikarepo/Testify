import { QueryClient } from '@tanstack/react-query';
import { HttpError } from './http-error';

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        refetchOnWindowFocus: false,
        retry: (failureCount, error) => {
          if (error instanceof HttpError) {
            // A cancelled request is not a failure; retrying would immediately
            // spend more of a mobile connection on data nobody is waiting for.
            if (error.isAbortError) return false;
            if (error.status !== 0 && error.status < 500) return false;
          }
          return failureCount < 2;
        },
        // Mobile connections drop and recover constantly. Back off with a
        // little jitter so every cached query does not retry in lockstep the
        // moment the radio comes back.
        retryDelay: (attemptIndex, error) => {
          // A server that tells us when to retry knows better than the backoff.
          if (error instanceof HttpError && typeof error.retryAfterMs === 'number') {
            return Math.min(error.retryAfterMs, 30_000);
          }
          return Math.min(1000 * 2 ** attemptIndex, 15_000) + Math.round(Math.random() * 250);
        },
      },
      mutations: {
        retry: false,
      },
    },
  });
}

export const queryClient = createQueryClient();
