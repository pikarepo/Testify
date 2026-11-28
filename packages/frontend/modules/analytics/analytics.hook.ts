import {
  AttemptListQuerySchema,
  ExtendAttemptDTOSchema,
  StudentListQuerySchema,
  VoidAttemptDTOSchema,
  type AttemptListQueryDTO,
  type ExtendAttemptDTO,
  type StudentListQueryDTO,
  type VoidAttemptDTO,
} from 'app-shared';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuthStatus } from '../auth/auth.hook';
import { analyticsService } from './analytics.service';

export const ANALYTICS_QUERY_KEY = ['analytics'] as const;

export function useAnalyticsOverview() {
  return useQuery({
    queryKey: [...ANALYTICS_QUERY_KEY, 'overview'],
    queryFn: () => analyticsService.getOverview(),
    staleTime: 1000 * 30,
  });
}

export type StudentListInput = Partial<StudentListQueryDTO>;

export function useStudents(query: StudentListInput = {}) {
  const parsed = StudentListQuerySchema.parse(query);
  return useQuery({
    queryKey: [...ANALYTICS_QUERY_KEY, 'students', parsed],
    queryFn: () => analyticsService.listStudents(parsed),
    staleTime: 1000 * 30,
  });
}

export interface StudentInfiniteFilters {
  search?: string;
  limit?: number;
}

/** Page-based infinite feed (the API paginates with page/limit, not cursors). */
export function useInfiniteStudents(filters: StudentInfiniteFilters = {}) {
  const limit = filters.limit ?? 30;
  return useInfiniteQuery({
    queryKey: [...ANALYTICS_QUERY_KEY, 'students', 'infinite', filters],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      analyticsService.listStudents({
        page: pageParam,
        limit,
        ...(filters.search ? { search: filters.search } : {}),
      }),
    getNextPageParam: (lastPage) =>
      lastPage.meta.hasNextPage ? lastPage.meta.page + 1 : undefined,
    staleTime: 1000 * 30,
  });
}

export type AttemptListInput = Partial<AttemptListQueryDTO>;

/** Admin attempt ledger, optionally scoped to one student or status. */
export function useAllAttempts(query: AttemptListInput = {}) {
  const parsed = AttemptListQuerySchema.parse(query);
  return useQuery({
    queryKey: [...ANALYTICS_QUERY_KEY, 'attempts', parsed],
    queryFn: () => analyticsService.listAllAttempts(parsed),
    staleTime: 1000 * 15,
  });
}

export function useStudentReport(studentId: string) {
  return useQuery({
    queryKey: [...ANALYTICS_QUERY_KEY, 'student-report', studentId],
    queryFn: () => analyticsService.getStudentReport(studentId),
    enabled: Boolean(studentId),
    staleTime: 1000 * 30,
  });
}

export function useMyReport() {
  const signedIn = useAuthStatus();
  return useQuery({
    queryKey: [...ANALYTICS_QUERY_KEY, 'me', 'report'],
    queryFn: () => analyticsService.getMyReport(),
    enabled: signedIn,
    staleTime: 1000 * 30,
  });
}

export function useStudentAttempts(studentId: string) {
  return useQuery({
    queryKey: [...ANALYTICS_QUERY_KEY, 'student-attempts', studentId],
    queryFn: () => analyticsService.listStudentAttempts(studentId),
    enabled: Boolean(studentId),
    staleTime: 1000 * 30,
  });
}

export function useAdminAttemptDetail(attemptId: string) {
  return useQuery({
    queryKey: [...ANALYTICS_QUERY_KEY, 'attempt-detail', attemptId],
    queryFn: () => analyticsService.getAttemptDetail(attemptId),
    enabled: Boolean(attemptId),
    staleTime: 1000 * 60,
  });
}

export function useExtendAttempt() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { attemptId: string; dto: ExtendAttemptDTO }) =>
      analyticsService.extendAttempt(
        input.attemptId,
        ExtendAttemptDTOSchema.parse(input.dto),
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ANALYTICS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['attempts'] });
    },
  });
}

export function useVoidAttempt() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { attemptId: string; dto: VoidAttemptDTO }) =>
      analyticsService.voidAttempt(input.attemptId, VoidAttemptDTOSchema.parse(input.dto)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ANALYTICS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['attempts'] });
    },
  });
}
