import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type ProgressQuery,
  type QuizBlueprintScope,
  type StartAttemptInput,
  useAbandonAttempt as useServerAbandonAttempt,
  useActiveAttempt as useServerActiveAttempt,
  useMyAssignments as useServerMyAssignments,
  useMyAttempts as useServerMyAttempts,
  useMyProgress as useServerMyProgress,
  useMyReport as useServerMyReport,
  useQuizBlueprint,
  useSaveProgress as useServerSaveProgress,
  useStartAttempt as useServerStartAttempt,
  useSubmitAttempt as useServerSubmitAttempt,
  useSubjects,
} from 'app-frontend';
import type { SubmitAttemptDTO } from 'app-shared';
import {
  abandonGuestAttempt,
  getGuestActiveAttempt,
  getGuestProgress,
  getGuestReport,
  listGuestAttemptSummaries,
  saveGuestProgress,
  startGuestAttempt,
  submitGuestAttempt,
} from '@/lib/student/guest-attempts';
import { useStudentAccess } from './use-student-access';

/**
 * Access-aware data hooks: a signed-in student talks to the API, a guest works
 * from the attempts stored on this device. Screens import from here instead of
 * `app-frontend` so the same screen serves both modes.
 *
 * Guest attempts stay on the device and never sync to an account, exactly like
 * the web build.
 */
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

/** Assignments are server-side only; guests have none until they sign in. */
export function useStudentAssignments(midtermId?: string) {
  const access = useStudentAccess();
  return useServerMyAssignments(access.signedIn && access.hasClass, midtermId);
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
      return listGuestAttemptSummaries(classId, midtermId);
    },
    enabled: access.isGuest && Boolean(classId),
    staleTime: 1000 * 10,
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
