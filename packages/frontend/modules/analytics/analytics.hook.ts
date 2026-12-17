import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  attemptListQueryType,
  extendAttemptType,
  Id,
  searchType,
  studentListQueryType,
  voidAttemptType,
} from 'app-shared';
import {
  attemptListQueryDto,
  extendAttemptDto,
  reviewResponseDto,
  studentListQueryDto,
  voidAttemptDto,
} from 'app-shared';
import { useAuthStatus, useViewerId, viewerQueryKey } from '../auth/auth.hook';
import type { ProgressQuery, ReviewAttemptBody } from './analytics.service';
import { analyticsService, subjectIdsCsv } from './analytics.service';
export const ANALYTICS_QUERY_KEY = ['analytics'] as const;
export const PROGRESS_QUERY_KEY = [...ANALYTICS_QUERY_KEY, 'progress'] as const;

/** Stable, serializable cache key for the optional progress filters. */
function progressFilters(query: ProgressQuery = {}) {
  return {
    midtermId: query.midtermId ?? '',
    subjectIds: subjectIdsCsv(query.subjectIds),
  };
}

export function useAnalyticsOverview() {
  const signedIn = useAuthStatus();
  const viewer = useViewerId();
  return useQuery({
    queryKey: viewerQueryKey(ANALYTICS_QUERY_KEY, viewer, 'overview'),
    queryFn: ({ signal }) => analyticsService.getOverview({ signal }),
    enabled: signedIn,
    staleTime: 1000 * 30,
  });
}

export type StudentListInput = Partial<studentListQueryType>;

export function useStudents(query: StudentListInput = {}) {
  const parsed = studentListQueryDto.parse(query);
  const signedIn = useAuthStatus();
  const viewer = useViewerId();
  return useQuery({
    queryKey: viewerQueryKey(ANALYTICS_QUERY_KEY, viewer, 'students', parsed),
    queryFn: ({ signal }) => analyticsService.listStudents(parsed, { signal }),
    enabled: signedIn,
    staleTime: 1000 * 30,
  });
}

export interface StudentInfiniteFilters {
  search?: searchType;
  limit?: number;
}

/** Page-based infinite feed (the API paginates with page/limit, not cursors). */
export function useInfiniteStudents(filters: StudentInfiniteFilters = {}) {
  const limit = filters.limit ?? 30;
  const signedIn = useAuthStatus();
  const viewer = useViewerId();
  return useInfiniteQuery({
    queryKey: viewerQueryKey(ANALYTICS_QUERY_KEY, viewer, 'students', 'infinite', filters),
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) =>
      analyticsService.listStudents(
        {
          page: pageParam,
          limit,
          ...(filters.search ? { search: filters.search } : {}),
        },
        { signal },
      ),
    getNextPageParam: (lastPage) =>
      lastPage.meta.hasNextPage ? lastPage.meta.page + 1 : undefined,
    enabled: signedIn,
    staleTime: 1000 * 30,
  });
}

export type AttemptListInput = Partial<attemptListQueryType>;

/** Admin attempt ledger, optionally scoped to one student or status. */
export function useAllAttempts(query: AttemptListInput = {}) {
  const parsed = attemptListQueryDto.parse(query);
  const signedIn = useAuthStatus();
  const viewer = useViewerId();
  return useQuery({
    queryKey: viewerQueryKey(ANALYTICS_QUERY_KEY, viewer, 'attempts', parsed),
    queryFn: ({ signal }) => analyticsService.listAllAttempts(parsed, { signal }),
    enabled: signedIn,
    staleTime: 1000 * 15,
  });
}

export function useStudentReport(studentId: Id) {
  const signedIn = useAuthStatus();
  const viewer = useViewerId();
  return useQuery({
    queryKey: viewerQueryKey(ANALYTICS_QUERY_KEY, viewer, 'student-report', studentId),
    queryFn: ({ signal }) => analyticsService.getStudentReport(studentId, { signal }),
    enabled: signedIn && Boolean(studentId),
    staleTime: 1000 * 30,
  });
}

export function useMyReport(midtermId?: Id) {
  const signedIn = useAuthStatus();
  const viewer = useViewerId();
  return useQuery({
    queryKey: viewerQueryKey(ANALYTICS_QUERY_KEY, viewer, 'me', 'report', midtermId ?? ''),
    queryFn: ({ signal }) => analyticsService.getMyReport(midtermId, { signal }),
    enabled: signedIn,
    staleTime: 1000 * 30,
  });
}

/** Signed-in student's progress; filters are part of the cache key. */
export function useMyProgress(query: ProgressQuery = {}) {
  const signedIn = useAuthStatus();
  const viewer = useViewerId();
  return useQuery({
    queryKey: viewerQueryKey(PROGRESS_QUERY_KEY, viewer, 'me', progressFilters(query)),
    queryFn: ({ signal }) => analyticsService.getMyProgress(query, { signal }),
    enabled: signedIn,
    staleTime: 1000 * 30,
  });
}

/** Admin view of a single student's progress with the same filters. */
export function useStudentProgress(studentId: Id, query: ProgressQuery = {}) {
  const signedIn = useAuthStatus();
  const viewer = useViewerId();
  return useQuery({
    queryKey: viewerQueryKey(
      PROGRESS_QUERY_KEY,
      viewer,
      'student',
      studentId,
      progressFilters(query),
    ),
    queryFn: ({ signal }) => analyticsService.getStudentProgress(studentId, query, { signal }),
    enabled: signedIn && Boolean(studentId),
    staleTime: 1000 * 30,
  });
}

export function useStudentAttempts(studentId: Id) {
  const signedIn = useAuthStatus();
  const viewer = useViewerId();
  return useQuery({
    queryKey: viewerQueryKey(ANALYTICS_QUERY_KEY, viewer, 'student-attempts', studentId),
    queryFn: ({ signal }) => analyticsService.listStudentAttempts(studentId, { signal }),
    enabled: signedIn && Boolean(studentId),
    staleTime: 1000 * 30,
  });
}

export function useAdminAttemptDetail(attemptId: Id) {
  const signedIn = useAuthStatus();
  const viewer = useViewerId();
  return useQuery({
    queryKey: viewerQueryKey(ANALYTICS_QUERY_KEY, viewer, 'attempt-detail', attemptId),
    queryFn: ({ signal }) => analyticsService.getAttemptDetail(attemptId, { signal }),
    enabled: signedIn && Boolean(attemptId),
    staleTime: 1000 * 60,
  });
}

export function useExtendAttempt() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { attemptId: Id; dto: extendAttemptType }) =>
      analyticsService.extendAttempt(input.attemptId, extendAttemptDto.parse(input.dto)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ANALYTICS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: PROGRESS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['attempts'] });
    },
  });
}

export function useVoidAttempt() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { attemptId: Id; dto: voidAttemptType }) =>
      analyticsService.voidAttempt(input.attemptId, voidAttemptDto.parse(input.dto)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ANALYTICS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: PROGRESS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['attempts'] });
    },
  });
}

export function useDeleteAttempt() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (attemptId: Id) => analyticsService.deleteAttempt(attemptId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ANALYTICS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: PROGRESS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['attempts'] });
    },
  });
}

/** Instructor grading decision for a written response; refreshes progress too. */
export function useReviewAttemptResponse() {
  const queryClient = useQueryClient();
  const viewer = useViewerId();
  return useMutation({
    mutationFn: (input: { attemptId: Id; body: ReviewAttemptBody }) =>
      analyticsService.reviewAttemptResponse(input.attemptId, {
        ...reviewResponseDto.parse(input.body),
        ...(input.body.questionId ? { questionId: input.body.questionId } : {}),
      }),
    onSuccess: (_result, input) => {
      queryClient.invalidateQueries({ queryKey: PROGRESS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ANALYTICS_QUERY_KEY });
      queryClient.invalidateQueries({
        queryKey: viewerQueryKey(['attempts'], viewer, 'detail', input.attemptId),
      });
    },
  });
}
