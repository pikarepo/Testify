'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { StudentProgress } from 'app-domain';
import {
  type PracticeInput,
  type ProgressQuery,
  type QuizBlueprintScope,
  type StartAttemptInput,
  useQuizBlueprint,
  useAbandonAttempt as useServerAbandonAttempt,
  useActiveAttempt as useServerActiveAttempt,
  useAttemptDetail as useServerAttemptDetail,
  useMyAssignments as useServerMyAssignments,
  useMyAttempts as useServerMyAttempts,
  useMyProgress as useServerMyProgress,
  useMyReport as useServerMyReport,
  useSaveProgress as useServerSaveProgress,
  useStartAttempt as useServerStartAttempt,
  useSubmitAttempt as useServerSubmitAttempt,
  useSubjects,
} from 'app-frontend';
import type { SubmitAttemptDTO } from 'app-shared';
import { useStudentAccess } from './access';
import {
  abandonGuestAttempt,
  getGuestActiveAttempt,
  getGuestAttemptDetail,
  getGuestProgress,
  getGuestReport,
  listGuestAttemptSummaries,
  saveGuestProgress,
  startGuestAttempt,
  submitGuestAttempt,
} from './guest-attempts';
import { offlineDownloads } from './offline';

const GUEST_KEY = ['guest'] as const;

function guestKey(...parts: unknown[]) {
  return [...GUEST_KEY, ...parts];
}

function useInvalidateGuestData() {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: GUEST_KEY });
  };
}

/* ── Catalog reads ────────────────────────────────────────────────────────── */

/** Class-scoped blueprint; guests may load it once their code is verified. */
export function useStudentBlueprint(scope: QuizBlueprintScope = {}) {
  const access = useStudentAccess();
  return useQuizBlueprint(scope, access.hasClass);
}

/** Class subjects from the account's class or the verified guest class. */
export function useStudentSubjects() {
  const access = useStudentAccess();
  return useSubjects(access.classId ?? undefined, access.hasClass);
}

export function useStudentAssignments(midtermId?: string) {
  const access = useStudentAccess();
  return useServerMyAssignments(access.hasClass, midtermId);
}

/* ── Graded attempts ──────────────────────────────────────────────────────── */

export function useActiveAttempt() {
  const access = useStudentAccess();
  const server = useServerActiveAttempt();
  const classId = access.classId;
  const guest = useQuery({
    queryKey: guestKey('active', classId),
    queryFn: () => (classId ? getGuestActiveAttempt(classId) : Promise.resolve(null)),
    enabled: access.isGuest && Boolean(classId),
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
  return access.isGuest ? guest : server;
}

export function useStartAttempt() {
  const access = useStudentAccess();
  const invalidate = useInvalidateGuestData();
  const server = useServerStartAttempt();
  const guest = useMutation({
    mutationFn: (input: StartAttemptInput) => {
      if (!access.classId) throw new Error('Verify your class enrollment code first.');
      return startGuestAttempt({ ...input, classId: access.classId });
    },
    onSuccess: invalidate,
  });
  return access.isGuest ? guest : server;
}

export function useSaveProgress() {
  const access = useStudentAccess();
  const invalidate = useInvalidateGuestData();
  const server = useServerSaveProgress();
  const guest = useMutation({
    mutationFn: (input: { attemptId: string; dto: Parameters<typeof saveGuestProgress>[1] }) =>
      saveGuestProgress(input.attemptId, input.dto),
    onSuccess: invalidate,
  });
  return access.isGuest ? guest : server;
}

export function useSubmitAttempt() {
  const access = useStudentAccess();
  const invalidate = useInvalidateGuestData();
  const server = useServerSubmitAttempt();
  const guest = useMutation({
    mutationFn: (input: { attemptId: string; dto: SubmitAttemptDTO }) =>
      submitGuestAttempt(input.attemptId, input.dto),
    onSuccess: invalidate,
  });
  return access.isGuest ? guest : server;
}

export function useAbandonAttempt() {
  const access = useStudentAccess();
  const invalidate = useInvalidateGuestData();
  const server = useServerAbandonAttempt();
  const guest = useMutation({
    mutationFn: (attemptId: string) => abandonGuestAttempt(attemptId),
    onSuccess: invalidate,
  });
  return access.isGuest ? guest : server;
}

export function useMyAttempts(midtermId?: string) {
  const access = useStudentAccess();
  const server = useServerMyAttempts(midtermId);
  const classId = access.classId;
  const guest = useQuery({
    queryKey: guestKey('attempts', classId, midtermId ?? 'all'),
    queryFn: async () => {
      if (!classId) return [];
      const rows = await listGuestAttemptSummaries(classId);
      return midtermId ? rows.filter((row) => row.midtermId === midtermId) : rows;
    },
    enabled: access.isGuest && Boolean(classId),
    staleTime: 1000 * 10,
  });
  return access.isGuest ? guest : server;
}

export function useAttemptDetail(attemptId: string) {
  const access = useStudentAccess();
  const server = useServerAttemptDetail(attemptId);
  const classId = access.classId;
  const guest = useQuery({
    queryKey: guestKey('attempt', classId, attemptId),
    queryFn: () => (classId ? getGuestAttemptDetail(classId, attemptId) : Promise.resolve(null)),
    enabled: access.isGuest && Boolean(classId) && Boolean(attemptId),
    staleTime: 1000 * 30,
  });
  return access.isGuest ? guest : server;
}

/* ── Reports and progress ─────────────────────────────────────────────────── */

export function useMyReport(midtermId?: string) {
  const access = useStudentAccess();
  const server = useServerMyReport(midtermId);
  const classId = access.classId;
  const guest = useQuery({
    queryKey: guestKey('report', classId, midtermId ?? 'all'),
    queryFn: () => (classId ? getGuestReport(classId, midtermId) : Promise.resolve(null)),
    enabled: access.isGuest && Boolean(classId),
    staleTime: 1000 * 15,
  });
  return access.isGuest ? guest : server;
}

export function useMyProgress(query: ProgressQuery = {}) {
  const access = useStudentAccess();
  const server = useServerMyProgress(query);
  const classId = access.classId;
  const guest = useQuery({
    queryKey: guestKey('progress', classId),
    queryFn: () => (classId ? getGuestProgress(classId) : Promise.resolve(null)),
    enabled: access.isGuest && Boolean(classId),
    staleTime: 1000 * 15,
  });
  return access.isGuest ? guest : server;
}

/* ── Practice (server-selected questions, answers are public) ─────────────── */

export type { PracticeInput };
export type GuestProgress = StudentProgress;

/** Offline files saved by this browser (guests only). */
export function useOfflineDownloads(enabled: boolean) {
  return useQuery({
    queryKey: guestKey('downloads'),
    queryFn: offlineDownloads,
    enabled,
    staleTime: 1000 * 30,
  });
}
