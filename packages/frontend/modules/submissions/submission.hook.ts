import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Id, PaperAnnotations, passwordType } from 'app-shared';
import type { UploadProgressHandler } from '../../lib';
import { useAuthStatus, useViewerId } from '../auth/auth.hook';
import { submissionService } from './submission.service';
export const SUBMISSION_QUERY_KEY = ['submissions'] as const;

export function useMyPaperSubmission(assignmentId: Id | null) {
  const signedIn = useAuthStatus();
  const viewer = useViewerId();
  return useQuery({
    queryKey: [...SUBMISSION_QUERY_KEY, 'mine', assignmentId, viewer],
    queryFn: ({ signal }) => submissionService.mine(assignmentId as string, { signal }),
    enabled: signedIn && Boolean(assignmentId),
    staleTime: 5_000,
  });
}

export function useAssignmentSubmissions(assignmentId: Id | null) {
  return useQuery({
    queryKey: [...SUBMISSION_QUERY_KEY, 'list', assignmentId],
    queryFn: ({ signal }) =>
      submissionService.listForAssignment(assignmentId as string, { signal }),
    enabled: Boolean(assignmentId),
    staleTime: 5_000,
  });
}

export function usePaperSubmission(submissionId: Id | null) {
  return useQuery({
    queryKey: [...SUBMISSION_QUERY_KEY, 'detail', submissionId],
    queryFn: ({ signal }) => submissionService.getForAdmin(submissionId as string, { signal }),
    enabled: Boolean(submissionId),
    staleTime: 2_000,
  });
}

export function useUploadPaperPage() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      assignmentId: Id;
      file: File;
      password?: passwordType;
      onProgress?: UploadProgressHandler;
    }) =>
      submissionService.uploadPage(input.assignmentId, input.file, input.password, {
        onProgress: input.onProgress,
      }),
    onSuccess: () => void client.invalidateQueries({ queryKey: [...SUBMISSION_QUERY_KEY, 'mine'] }),
  });
}

export function useDeletePaperPage() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { assignmentId: Id; pageId: Id; password?: passwordType }) =>
      submissionService.deletePage(input.assignmentId, input.pageId, input.password),
    onSuccess: () => void client.invalidateQueries({ queryKey: [...SUBMISSION_QUERY_KEY, 'mine'] }),
  });
}

export function useSubmitPaper() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { assignmentId: Id; password?: passwordType }) =>
      submissionService.submitPaper(input.assignmentId, input.password),
    onSuccess: () => void client.invalidateQueries({ queryKey: [...SUBMISSION_QUERY_KEY, 'mine'] }),
  });
}

export function useUploadAssignmentFile() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      assignmentId: Id;
      file: File;
      password?: passwordType;
      onProgress?: UploadProgressHandler;
    }) =>
      submissionService.uploadFile(input.assignmentId, input.file, input.password, {
        onProgress: input.onProgress,
      }),
    onSuccess: () => void client.invalidateQueries({ queryKey: [...SUBMISSION_QUERY_KEY, 'mine'] }),
  });
}

export function useDeleteAssignmentFile() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { assignmentId: Id; password?: passwordType }) =>
      submissionService.deleteFile(input.assignmentId, input.password),
    onSuccess: () => void client.invalidateQueries({ queryKey: [...SUBMISSION_QUERY_KEY, 'mine'] }),
  });
}

export function useSubmitFileAssignment() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { assignmentId: Id; password?: passwordType }) =>
      submissionService.submit(input.assignmentId, input.password),
    onSuccess: () => void client.invalidateQueries({ queryKey: [...SUBMISSION_QUERY_KEY, 'mine'] }),
  });
}

export function useDeleteSubmission() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (submissionId: Id) => submissionService.deleteForAdmin(submissionId),
    onSuccess: () => void client.invalidateQueries({ queryKey: SUBMISSION_QUERY_KEY }),
  });
}

export function useSavePageAnnotations() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { pageId: Id; annotations: PaperAnnotations }) =>
      submissionService.saveAnnotations(input.pageId, input.annotations),
    onSuccess: () =>
      void client.invalidateQueries({ queryKey: [...SUBMISSION_QUERY_KEY, 'detail'] }),
  });
}
