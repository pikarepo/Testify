import type { ProfileSnapshot, Role } from 'app-domain';
import {
  type QueryClient,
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
  queryClient.setQueryData([...AUTH_QUERY_KEY, 'me'], result.profile);
  // Blueprint data is profile-scoped; drop the previous viewer's copy.
  queryClient.removeQueries({ queryKey: ['quiz'] });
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
      // Drop user-scoped data. The blueprint is class-scoped too, so it must
      // not survive a sign-out and be reused by the next viewer.
      queryClient.removeQueries({ queryKey: AUTH_QUERY_KEY });
      queryClient.removeQueries({ queryKey: ['quiz'] });
      queryClient.removeQueries({ queryKey: ['analytics'] });
      queryClient.removeQueries({ queryKey: ['attempts'] });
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
      queryClient.setQueryData<ProfileSnapshot | undefined>(
        [...AUTH_QUERY_KEY, 'me'],
        (profile) => (profile ? { ...profile, ...input } : profile),
      );
      await queryClient.invalidateQueries({ queryKey: ['quiz'] });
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
