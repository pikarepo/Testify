'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ProfileSnapshot } from 'app-domain';
import {
  type ClassEnrollmentCode,
  EnrollmentCodeCreateDTOSchema,
  EnrollmentCodeUpdateDTOSchema,
} from 'app-shared';
import { authAdapter } from '../../adapters/auth';
import { AUTH_QUERY_KEY, clearUserScopedQueries, useAuthStatus } from '../auth/auth.hook';
import {
  type EnrollmentCodeCreateInput,
  type EnrollmentCodeUpdateInput,
  enrollmentService,
} from './enrollment.service';

export const ENROLLMENT_QUERY_KEY = ['enrollment'] as const;

export function useEnrollmentCodes(classId?: string) {
  const signedIn = useAuthStatus();
  return useQuery({
    queryKey: [...ENROLLMENT_QUERY_KEY, 'codes', classId ?? 'all'],
    queryFn: ({ signal }) => enrollmentService.listCodes(classId, { signal }),
    enabled: signedIn,
    staleTime: 1000 * 15,
  });
}

export function useCreateEnrollmentCode() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: EnrollmentCodeCreateInput) =>
      enrollmentService.createCode(EnrollmentCodeCreateDTOSchema.parse(input)),
    onSuccess: (created: ClassEnrollmentCode) => {
      queryClient.invalidateQueries({ queryKey: [...ENROLLMENT_QUERY_KEY, 'codes'] });
      queryClient.setQueryData(
        [...ENROLLMENT_QUERY_KEY, 'codes', created.classId],
        (current: ClassEnrollmentCode[] | undefined) => (current ? [created, ...current] : current),
      );
    },
  });
}

export function useUpdateEnrollmentCode() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; patch: EnrollmentCodeUpdateInput }) =>
      enrollmentService.updateCode(input.id, EnrollmentCodeUpdateDTOSchema.parse(input.patch)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [...ENROLLMENT_QUERY_KEY, 'codes'] });
    },
  });
}

export function useDeleteEnrollmentCode() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => enrollmentService.deleteCode(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [...ENROLLMENT_QUERY_KEY, 'codes'] });
    },
  });
}

/** Public verification; the caller stores the returned class access locally. */
export function useVerifyEnrollmentCode() {
  return useMutation({
    mutationFn: (code: string) => enrollmentService.verify(code),
  });
}

/** Signed-in students without a class: bind the code's class to the account. */
export function useJoinEnrollmentCode() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (code: string) => enrollmentService.joinClass(code),
    onSuccess: async (verified) => {
      const current = await authAdapter.getProfile();
      if (current) {
        await authAdapter.updateProfile({
          ...current,
          classId: verified.class.id,
          semesterId: verified.class.semesterId,
        });
      }
      // Class changes the scope of quizzes, attempts, assignments and reports.
      clearUserScopedQueries(queryClient, { preserveCurrentProfile: true });
      queryClient.setQueryData<ProfileSnapshot | undefined>([...AUTH_QUERY_KEY, 'me'], (profile) =>
        profile
          ? {
              ...profile,
              classId: verified.class.id,
              semesterId: verified.class.semesterId,
            }
          : profile,
      );
    },
  });
}
