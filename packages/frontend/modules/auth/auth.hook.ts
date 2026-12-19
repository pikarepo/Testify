import {
  type QueryClient,
  type QueryKey,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type { ProfileSnapshot, Role } from 'app-domain';
import type { Id, nameType } from 'app-shared';
import { useEffect } from 'react';
import {
  authAdapter,
  DEFAULT_STORAGE_KEY,
  emitAuthChanged,
  subscribeAuthChanged,
} from '../../adapters/auth';
import { HttpError } from '../../lib/http-error';
import { catalogService } from '../catalog/catalog.service';
import { type AuthResult, authService, completeGoogleSignIn } from './auth.service';

export const AUTH_QUERY_KEY = ['auth'] as const;

/** The one query that decides whether a viewer is signed in. */
export const AUTH_SESSION_QUERY_KEY = [...AUTH_QUERY_KEY, 'me'] as const;

/**
 * Explicit authentication lifecycle. `initializing` means the session has not
 * been resolved yet — it must never be rendered or treated as signed out.
 */
export type AuthStatus = 'initializing' | 'authenticated' | 'unauthenticated' | 'error';

/**
 * Viewer id the server last confirmed during this page load. A change means a
 * different account is now using the tab, so the previous account's cached
 * data must be dropped before it is ever rendered.
 */
let confirmedViewerId: Id | null = null;

/** Reset the in-memory viewer tracking (tests and a full app remount). */
export function resetAuthSessionState(): void {
  confirmedViewerId = null;
}

/**
 * Drops every viewer-scoped cache on sign-in, sign-out, refresh and account
 * switch. Public caches stay untouched on purpose: catalog structure reads
 * (semesters, classes, midterms, subjects, tree, chapters, topics, questions,
 * content) are not private, and the theme is a local preference. Only the
 * viewer-dependent catalog subtrees (assignments, blocked) are removed.
 * Pass `preserveCurrentProfile` when the `me` entry will be overwritten in the
 * same tick, so mounted observers are not torn down and refetched.
 */
export function clearUserScopedQueries(
  queryClient: QueryClient,
  options: { preserveCurrentProfile?: boolean } = {},
): void {
  const namespaces: QueryKey[] = [
    ['quiz'],
    ['analytics'],
    ['attempts'],
    ['submissions'],
    ['catalog', 'assignments'],
    ['catalog', 'blocked'],
    ['admin'],
    options.preserveCurrentProfile ? [...AUTH_QUERY_KEY, 'users'] : AUTH_QUERY_KEY,
  ];
  for (const queryKey of namespaces) {
    queryClient.removeQueries({ queryKey });
  }
}

/**
 * Appends the authenticated viewer id to a user-scoped key. It is the last
 * segment so existing prefix invalidations (e.g. `['attempts', 'my']`) keep
 * working, while two accounts can never resolve to the same cache entry.
 */
export function viewerQueryKey(
  namespace: readonly unknown[],
  viewerId: Id,
  ...parts: unknown[]
): QueryKey {
  return [...namespace, ...parts, viewerId || 'anonymous'];
}

/** Viewer id for key scoping; 'anonymous' until the profile is available. */
export function useViewerId(): Id {
  const { data: profile } = useMe();
  return profile?.id ?? 'anonymous';
}

/**
 * Reconciles the browser's cached profile with the server-confirmed viewer.
 * Runs once per session fetch (React Query deduplicates the request), never in
 * a component effect, so many consumers cannot race each other here.
 */
async function reconcileViewer(
  queryClient: QueryClient,
  profile: ProfileSnapshot | null,
): Promise<void> {
  const nextViewerId = profile?.id ?? null;
  const previousViewerId = confirmedViewerId;
  confirmedViewerId = nextViewerId;

  if (previousViewerId !== null && nextViewerId !== null && previousViewerId !== nextViewerId) {
    // A different account owns this tab now. Drop the old account's data and
    // keep only the profile that is about to be rendered.
    clearUserScopedQueries(queryClient, { preserveCurrentProfile: true });
  }

  if (!profile) {
    if (authAdapter.isSignedIn()) await authAdapter.clear();
    else emitAuthChanged();
    return;
  }

  const cachedProfile = await authAdapter.getProfile();
  const cacheIsCurrent =
    cachedProfile !== null &&
    cachedProfile.id === profile.id &&
    cachedProfile.fullName === profile.fullName &&
    cachedProfile.role === profile.role &&
    cachedProfile.classId === profile.classId &&
    cachedProfile.semesterId === profile.semesterId;
  if (!cacheIsCurrent) await authAdapter.setSession({ profile });
}

/**
 * Resolves the current session from the server. A 401 is a real answer
 * ("no session"); network and server failures stay errors so a broken request
 * is never reported as a signed-out user.
 */
export async function requestAuthSession(
  queryClient: QueryClient,
  signal?: AbortSignal,
): Promise<ProfileSnapshot | null> {
  let profile: ProfileSnapshot | null;
  try {
    profile = await authService.me(signal ? { signal } : undefined);
  } catch (error) {
    if (error instanceof HttpError && error.isAuthError) {
      await reconcileViewer(queryClient, null);
      return null;
    }
    throw error;
  }
  await reconcileViewer(queryClient, profile);
  return profile;
}

async function persistSession(queryClient: QueryClient, result: AuthResult): Promise<void> {
  await authAdapter.setSession(result);
  confirmedViewerId = result.profile.id;
  // Clear other viewers' data, then seed the freshly fetched profile. Do NOT
  // remove the profile entry itself: that tears down every mounted observer
  // and makes them all refetch at once.
  clearUserScopedQueries(queryClient, { preserveCurrentProfile: true });
  queryClient.setQueryData(AUTH_SESSION_QUERY_KEY, result.profile);
}

/** Call on the page Supabase redirects back to after Google sign-in. */
export function useCompleteGoogleSignIn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      completeGoogleSignIn(() =>
        queryClient.fetchQuery({
          queryKey: AUTH_SESSION_QUERY_KEY,
          queryFn: () => authService.me(),
          staleTime: 0,
        }),
      ),
    onSuccess: async (result) => {
      if (result) await persistSession(queryClient, result);
    },
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => authService.logout(),
    onSettled: async () => {
      await authAdapter.clear();
      confirmedViewerId = null;
      // Emit before dropping caches so no observer reads a stale session
      // against the next account's data.
      emitAuthChanged();
      // Drop every viewer-scoped namespace so the next account starts clean.
      clearUserScopedQueries(queryClient);
      // Record the answer locally instead of refetching just to learn it.
      queryClient.setQueryData(AUTH_SESSION_QUERY_KEY, null);
    },
  });
}

/**
 * The single session query. `data` is the profile, `null` an explicit
 * unauthenticated answer, and an error means the session is still unknown.
 * It always runs once so an httpOnly cookie session is found even when the
 * local profile cache is missing or blocked.
 */
export function useMe() {
  return useQuery({
    queryKey: AUTH_SESSION_QUERY_KEY,
    queryFn: ({ client, signal }) => requestAuthSession(client, signal),
    staleTime: 1000 * 60 * 5,
    gcTime: 1000 * 60 * 30,
    refetchOnWindowFocus: false,
  });
}

/** Maps a session query result to the explicit lifecycle, in one place. */
export function authStatusFor(result: {
  data: ProfileSnapshot | null | undefined;
  isPending: boolean;
  isError: boolean;
}): AuthStatus {
  if (result.isPending) return 'initializing';
  if (result.isError) return 'error';
  if (result.data) return 'authenticated';
  return 'unauthenticated';
}

/**
 * Explicit auth lifecycle for UI that must not guess. Use `status` instead of
 * a boolean whenever an unresolved check must not look like a signed-out user.
 */
export function useAuthState(): { status: AuthStatus; profile: ProfileSnapshot | null } {
  const { data, isPending, isError } = useMe();
  const status = authStatusFor({ data, isPending, isError });
  return { status, profile: status === 'authenticated' ? (data ?? null) : null };
}

/**
 * Boolean convenience for query `enabled` flags. False covers both "signed
 * out" and "not resolved yet", so queries wait for authentication instead of
 * firing with the wrong credentials.
 */
export function useAuthStatus(): boolean {
  const { data } = useMe();
  return Boolean(data);
}

/**
 * Keeps the session query in step with the auth adapter. A request that gets a
 * 401 clears the adapter, which emits this event: without handling it the nav
 * keeps claiming a signed-in viewer until the next refetch. Mounted once.
 */
export function useAuthSessionSync(): void {
  const queryClient = useQueryClient();
  useEffect(() => {
    const markSignedOut = () => {
      if (authAdapter.isSignedIn()) return;
      if (queryClient.getQueryData(AUTH_SESSION_QUERY_KEY) == null) return;
      queryClient.setQueryData(AUTH_SESSION_QUERY_KEY, null);
      clearUserScopedQueries(queryClient);
    };

    const unsubscribe = subscribeAuthChanged(markSignedOut);

    const onStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== DEFAULT_STORAGE_KEY) return;
      markSignedOut();
      void queryClient.invalidateQueries({ queryKey: AUTH_SESSION_QUERY_KEY });
    };

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('storage', onStorage);
    }
    return () => {
      unsubscribe();
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('storage', onStorage);
      }
    };
  }, [queryClient]);
}

/** Admin roster: every profile, not just students. */
export function useAdminUsers() {
  const signedIn = useAuthStatus();
  return useQuery({
    queryKey: [...AUTH_QUERY_KEY, 'users'],
    queryFn: ({ signal }) => authService.listUsers({ signal }),
    enabled: signedIn,
    staleTime: 1000 * 30,
  });
}

export function useUpdateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      id: Id;
      patch: {
        fullName?: nameType;
        role?: Role;
        classId?: Id | null;
        semesterId?: Id | null;
      };
    }) => authService.updateUser(input.id, input.patch),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [...AUTH_QUERY_KEY, 'users'] });
      await queryClient.invalidateQueries({ queryKey: AUTH_SESSION_QUERY_KEY });
    },
  });
}

/** Persists the class chosen after sign-in and refreshes the cached profile. */
export function useSelectClassroom() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { semesterId: Id; classId: Id }) => catalogService.selectClassroom(input),
    onSuccess: async (_result, input) => {
      const current = await authAdapter.getProfile();
      if (current) {
        await authAdapter.updateProfile({ ...current, ...input });
      }
      // The classroom changes the scope of quizzes, analytics and attempts.
      clearUserScopedQueries(queryClient, { preserveCurrentProfile: true });
      queryClient.setQueryData<ProfileSnapshot | null>(AUTH_SESSION_QUERY_KEY, (profile) =>
        profile ? { ...profile, ...input } : profile,
      );
    },
  });
}

export function useSetRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { userId: Id; role: Role }) =>
      authService.setRole(input.userId, input.role),
    onSuccess: (profile) => {
      queryClient.setQueryData<ProfileSnapshot | null>(AUTH_SESSION_QUERY_KEY, (current) =>
        current && current.id === profile.id ? profile : current,
      );
      queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['analytics'] });
    },
  });
}
