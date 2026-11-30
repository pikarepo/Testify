import type { ProfileSnapshot, Role } from 'app-domain';
import {
  type QueryClient,
  type QueryKey,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { AUTH_CHANGED_EVENT, authAdapter } from '../../adapters/auth';
import { catalogService } from '../catalog/catalog.service';
import {
  type AuthResult,
  authService,
  completeGoogleSignIn,
} from './auth.service';

export const AUTH_QUERY_KEY = ['auth'] as const;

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
    ['catalog', 'assignments'],
    ['catalog', 'blocked'],
    ['admin', 'settings'],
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
  viewerId: string,
  ...parts: unknown[]
): QueryKey {
  return [...namespace, ...parts, viewerId || 'anonymous'];
}

/** Viewer id for key scoping; 'anonymous' until the profile is available. */
export function useViewerId(): string {
  const { data: profile } = useMe();
  return profile?.id ?? 'anonymous';
}

function subscribeAuth(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(AUTH_CHANGED_EVENT, onStoreChange);
  window.addEventListener('storage', onStoreChange);
  return () => {
    window.removeEventListener(AUTH_CHANGED_EVENT, onStoreChange);
    window.removeEventListener('storage', onStoreChange);
  };
}

function authSnapshot(): boolean {
  return authAdapter.isSignedIn();
}

function authServerSnapshot(): boolean {
  // Hydration must match the server even when localStorage has a session.
  return false;
}

/** Server-safe signed-in flag for query `enabled` flags and conditional UI. */
export function useAuthStatus(): boolean {
  return useSyncExternalStore(subscribeAuth, authSnapshot, authServerSnapshot);
}

async function persistSession(queryClient: QueryClient, result: AuthResult): Promise<void> {
  await authAdapter.setSession(result);
  // Seed the freshly fetched profile. Do NOT clear the whole cache here: that
  // tears down every active query and makes them all refetch at once, which is
  // what produces the "unstable cache" / repeated /api/auth/me calls.
  clearUserScopedQueries(queryClient, { preserveCurrentProfile: true });
  queryClient.setQueryData([...AUTH_QUERY_KEY, 'me'], result.profile);
}

/** Call on the page Supabase redirects back to after Google sign-in. */
export function useCompleteGoogleSignIn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => completeGoogleSignIn(),
    onSuccess: async (result) => {
      if (result) await persistSession(queryClient, result);
    },
  });
}

export function useRefreshSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (refreshToken: string) => authService.refresh(refreshToken),
    onSuccess: async ({ session }) => {
      await authAdapter.updateSession(session);
      const profile = await authAdapter.getProfile();
      // A refresh can accompany an account switch; never reuse the old viewer's data.
      clearUserScopedQueries(queryClient, { preserveCurrentProfile: true });
      if (profile) {
        queryClient.setQueryData([...AUTH_QUERY_KEY, 'me'], profile);
      }
    },
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => authService.logout(),
    onSettled: async () => {
      await authAdapter.clear();
      // Drop every viewer-scoped namespace so the next account starts clean.
      clearUserScopedQueries(queryClient);
    },
  });
}

export function useMe() {
  const signedIn = useAuthStatus();
  return useQuery({
    queryKey: [...AUTH_QUERY_KEY, 'me'],
    queryFn: () => authService.me(),
    enabled: signedIn,
    staleTime: 1000 * 60 * 5,
    refetchOnWindowFocus: false,
  });
}

/** Admin roster: every profile, not just students. */
export function useAdminUsers() {
  return useQuery({
    queryKey: [...AUTH_QUERY_KEY, 'users'],
    queryFn: () => authService.listUsers(),
    staleTime: 1000 * 30,
  });
}

export function useUpdateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      id: string;
      patch: {
        fullName?: string;
        role?: Role;
        classId?: string | null;
        semesterId?: string | null;
      };
    }) => authService.updateUser(input.id, input.patch),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [...AUTH_QUERY_KEY, 'users'] });
      await queryClient.invalidateQueries({ queryKey: [...AUTH_QUERY_KEY, 'me'] });
    },
  });
}

/** Persists the class chosen after sign-in and refreshes the cached profile. */
export function useSelectClassroom() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { semesterId: string; classId: string }) =>
      catalogService.selectClassroom(input),
    onSuccess: async (_result, input) => {
      const current = await authAdapter.getProfile();
      if (current) {
        await authAdapter.updateProfile({ ...current, ...input });
      }
      // The classroom changes the scope of quizzes, analytics and attempts.
      clearUserScopedQueries(queryClient, { preserveCurrentProfile: true });
      queryClient.setQueryData<ProfileSnapshot | undefined>(
        [...AUTH_QUERY_KEY, 'me'],
        (profile) => (profile ? { ...profile, ...input } : profile),
      );
    },
  });
}

export function useSetRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { userId: string; role: Role }) =>
      authService.setRole(input.userId, input.role),
    onSuccess: (profile) => {
      queryClient.setQueryData<ProfileSnapshot | undefined>(
        [...AUTH_QUERY_KEY, 'me'],
        (current) => (current && current.id === profile.id ? profile : current),
      );
      queryClient.invalidateQueries({ queryKey: AUTH_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['analytics'] });
    },
  });
}
