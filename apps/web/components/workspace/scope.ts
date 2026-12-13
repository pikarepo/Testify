'use client';

import { useQueryClient } from '@tanstack/react-query';
import { selectCurrentMidterm } from 'app-domain';
import { useMidterms } from 'app-frontend';
import type { Id } from 'app-shared';
import { useEffect, useRef } from 'react';
import { useStudentAccess } from '@/lib/student/access';
import { useMyProgress, useStudentSubjects } from '@/lib/student/hooks';

/**
 * One access-aware scope shared by every workspace page.
 *
 * A signed-in student's class comes from their account; a guest's comes from
 * the verified enrollment code stored on this device. The backend still
 * re-validates the code for every class request. The current midterm is
 * admin-configured and resolved the same way for both modes.
 */
export function useWorkspaceScope() {
  const access = useStudentAccess();
  const queryClient = useQueryClient();
  const classId = access.classId ?? undefined;

  const subjectsQuery = useStudentSubjects();
  const midtermsQuery = useMidterms(classId ? { classId } : {}, Boolean(classId));
  const progressQuery = useMyProgress();

  const midterms = midtermsQuery.data ?? [];
  const progress = progressQuery.data;
  // Same rule the API and progress report use, so the label never points at a
  // different period than the one the server records attempts against.
  const fallbackMidterm = selectCurrentMidterm(midterms);
  const currentMidtermId = progress?.currentMidtermId ?? fallbackMidterm?.id ?? '';
  const currentMidtermName =
    progress?.currentMidtermName ?? fallbackMidterm?.name ?? 'Current midterm';

  // Catalog and quiz query keys are class-scoped, not midterm-scoped. When the
  // admin switches the current period, refetch them instead of serving a
  // minute of the previous midterm from the client cache.
  const lastCurrentMidtermId = useRef<string | null>(null);
  useEffect(() => {
    if (!currentMidtermId) return;
    if (lastCurrentMidtermId.current && lastCurrentMidtermId.current !== currentMidtermId) {
      void queryClient.invalidateQueries({ queryKey: ['catalog'] });
      void queryClient.invalidateQueries({ queryKey: ['quiz'] });
      void queryClient.invalidateQueries({ queryKey: ['attempts'] });
      void queryClient.invalidateQueries({ queryKey: ['analytics'] });
    }
    lastCurrentMidtermId.current = currentMidtermId;
  }, [currentMidtermId, queryClient]);

  return {
    access,
    profile: access.profile,
    guestClass: access.guestClass,
    isGuest: access.isGuest,
    signedIn: access.signedIn,
    loadingProfile: access.loading,
    classId,
    className: access.className,
    subjects: subjectsQuery.data ?? [],
    loadingSubjects: subjectsQuery.isLoading,
    midterms,
    loadingMidterms: midtermsQuery.isLoading,
    progress,
    loadingProgress: progressQuery.isLoading,
    currentMidtermId,
    currentMidtermName,
    /** True when neither an account nor a verified guest code supplies a class. */
    needsClass: access.needsClass,
  };
}

/** CSV scope for /practice and /test deep links. */
export function scopeHref(
  path: string,
  { subjectIds, midtermId }: { subjectIds?: Id[]; midtermId?: Id } = {},
): string {
  const params = new URLSearchParams();
  const ids = [...new Set((subjectIds ?? []).filter(Boolean))];
  if (ids.length) params.set('subjectId', ids.join(','));
  if (midtermId) params.set('midtermId', midtermId);
  const search = params.toString();
  return search ? `${path}?${search}` : path;
}
