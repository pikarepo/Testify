'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  DifficultyModeValue,
  Id,
  QuestionKindValue,
  QuestionTypeValue,
  titleType,
} from 'app-shared';
import { useAuthStatus } from '../auth/auth.hook';
import { catalogService } from './catalog.service';
export const CATALOG_QUERY_KEY = ['catalog'] as const;

const invalidateCatalog = (client: ReturnType<typeof useQueryClient>) =>
  client.invalidateQueries({ queryKey: CATALOG_QUERY_KEY });

export function useSemesters(enabled = true) {
  return useQuery({
    queryKey: [...CATALOG_QUERY_KEY, 'semesters'],
    queryFn: ({ signal }) => catalogService.listSemesters({ signal }),
    enabled,
    staleTime: 1000 * 60,
  });
}

export function useClasses(semesterId?: Id, enabled = true) {
  return useQuery({
    queryKey: [...CATALOG_QUERY_KEY, 'classes', semesterId ?? 'all'],
    queryFn: ({ signal }) => catalogService.listClasses(semesterId, { signal }),
    enabled,
    staleTime: 1000 * 60,
  });
}

export function useMidterms(params: { semesterId?: Id; classId?: Id } = {}, enabled = true) {
  return useQuery({
    queryKey: [
      ...CATALOG_QUERY_KEY,
      'midterms',
      params.semesterId ?? 'all',
      params.classId ?? 'all',
    ],
    queryFn: ({ signal }) => catalogService.listMidterms(params, { signal }),
    enabled,
    staleTime: 1000 * 60,
  });
}

export function useSubjects(classId?: Id, enabled = true) {
  return useQuery({
    queryKey: [...CATALOG_QUERY_KEY, 'subjects', classId ?? 'all'],
    queryFn: ({ signal }) => catalogService.listSubjects(classId, { signal }),
    enabled,
    staleTime: 1000 * 60,
  });
}

export function useSubjectTree(subjectId?: Id, enabled = true) {
  const id = subjectId ?? '';
  return useQuery({
    queryKey: [...CATALOG_QUERY_KEY, 'tree', id],
    queryFn: ({ signal }) => catalogService.getTree(id, { signal }),
    enabled: Boolean(id) && enabled,
    staleTime: 1000 * 60,
  });
}

export function useChapters(subjectId?: Id) {
  const id = subjectId ?? '';
  return useQuery({
    queryKey: [...CATALOG_QUERY_KEY, 'chapters', id],
    queryFn: ({ signal }) => catalogService.listChapters(id, { signal }),
    enabled: Boolean(id),
    staleTime: 1000 * 60,
  });
}

export function useAllChapters() {
  return useQuery({
    queryKey: [...CATALOG_QUERY_KEY, 'chapters', 'all'],
    queryFn: ({ signal }) => catalogService.listAllChapters({ signal }),
    staleTime: 1000 * 60,
  });
}

export function useTopics(params: { chapterId?: Id; subjectId?: Id }) {
  return useQuery({
    queryKey: [...CATALOG_QUERY_KEY, 'topics', params.subjectId, params.chapterId],
    queryFn: ({ signal }) => catalogService.listTopics(params, { signal }),
    enabled: Boolean(params.subjectId || params.chapterId),
    staleTime: 1000 * 60,
  });
}

export function useCatalogQuestions(scope: {
  subjectId?: Id;
  chapterId?: Id;
  topicId?: Id;
  questionKinds?: QuestionKindValue[];
  types?: QuestionTypeValue[];
  difficultyMode?: DifficultyModeValue;
  limit?: number;
  offset?: number;
  includeTotal?: boolean;
}) {
  return useQuery({
    queryKey: [
      ...CATALOG_QUERY_KEY,
      'questions',
      scope.subjectId,
      scope.chapterId,
      scope.topicId,
      scope.questionKinds?.join(',') ?? null,
      scope.types?.join(',') ?? null,
      scope.difficultyMode ?? null,
      scope.limit ?? null,
      scope.offset ?? null,
      scope.includeTotal ?? false,
    ],
    queryFn: ({ signal }) => catalogService.listQuestions(scope, { signal }),
    enabled: Boolean(scope.subjectId || scope.chapterId || scope.topicId),
    staleTime: 1000 * 30,
  });
}

export function useChapterContent(chapterId?: Id) {
  const id = chapterId ?? '';
  return useQuery({
    queryKey: [...CATALOG_QUERY_KEY, 'content', id],
    queryFn: ({ signal }) => catalogService.listContent(id, { signal }),
    enabled: Boolean(id),
    staleTime: 1000 * 30,
  });
}

export function useChapterContentFolders(chapterId?: Id) {
  const id = chapterId ?? '';
  return useQuery({
    queryKey: [...CATALOG_QUERY_KEY, 'content-folders', id],
    queryFn: ({ signal }) => catalogService.listFolders(id, { signal }),
    enabled: Boolean(id),
    staleTime: 1000 * 30,
  });
}

/** Content mutations refresh every `useChapterContent` query, including ZIPs. */
const invalidateChapterContent = (client: ReturnType<typeof useQueryClient>) =>
  client.invalidateQueries({ queryKey: [...CATALOG_QUERY_KEY, 'content'] });

export function useUploadChapterZip() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { chapterId: Id; file: File; title?: titleType }) =>
      catalogService.uploadZip(input.chapterId, input.file, input.title),
    onSuccess: () => invalidateChapterContent(client),
  });
}

export function useVerifyAssignmentPassword() {
  return useMutation({
    mutationFn: (input: { assignmentId: Id; password: string }) =>
      catalogService.verifyAssignmentPassword(input.assignmentId, input.password),
  });
}

export function useDeleteChapterContent() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: Id) => catalogService.deleteContent(id),
    onSuccess: () => invalidateChapterContent(client),
  });
}

export function useAssignments() {
  const signedIn = useAuthStatus();
  return useQuery({
    queryKey: [...CATALOG_QUERY_KEY, 'assignments'],
    queryFn: ({ signal }) => catalogService.listAssignments({ signal }),
    enabled: signedIn,
    staleTime: 1000 * 30,
  });
}

export function useMyAssignments(enabled = true, midtermId?: Id) {
  return useQuery({
    queryKey: [...CATALOG_QUERY_KEY, 'assignments', 'mine', midtermId ?? 'all'],
    queryFn: ({ signal }) => catalogService.listMyAssignments(midtermId, { signal }),
    enabled,
    staleTime: 1000 * 30,
  });
}

export function useBlockedUsers() {
  return useQuery({
    queryKey: [...CATALOG_QUERY_KEY, 'blocked'],
    queryFn: ({ signal }) => catalogService.listBlocked({ signal }),
    staleTime: 1000 * 60,
  });
}

/** Generic admin mutation: pass the catalog service call and it refreshes the tree. */
export function useCatalogMutation<TInput, TResult = unknown>(
  mutationFn: (input: TInput) => Promise<TResult>,
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: async () => {
      await invalidateCatalog(client);
      await client.invalidateQueries({ queryKey: ['quiz'] });
      await client.invalidateQueries({ queryKey: ['auth'] });
    },
  });
}
