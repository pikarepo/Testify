import { selectCurrentMidterm } from 'app-domain';
import { useMidterms } from 'app-frontend';
import { useMemo } from 'react';
import { useMyProgress, useStudentSubjects } from './use-student-attempts';
import { useStudentAccess } from './use-student-access';

/**
 * One access-aware scope shared by every screen.
 *
 * A guest's class comes from the verified enrollment code on this device; a
 * signed-in student's comes from their profile. The backend re-validates the
 * code on every class request. The current midterm is admin-configured and is
 * resolved the same way here as on the web workspace.
 */
export function useWorkspaceScope() {
  const access = useStudentAccess();
  const classId = access.classId ?? undefined;

  const subjectsQuery = useStudentSubjects();
  const midtermsQuery = useMidterms(classId ? { classId } : {}, Boolean(classId));
  const progressQuery = useMyProgress();

  const midterms = midtermsQuery.data ?? [];
  const progress = progressQuery.data;
  const fallbackMidterm = selectCurrentMidterm(midterms);
  const currentMidtermId = progress?.currentMidtermId ?? fallbackMidterm?.id ?? '';
  const currentMidtermName =
    progress?.currentMidtermName ?? fallbackMidterm?.name ?? 'Current midterm';

  // Memoized because every screen consumes this: a new object each render
  // would re-render each consumer and break their child memoization.
  return useMemo(
    () => ({
      access,
      classId,
      subjects: subjectsQuery.data ?? [],
      loadingSubjects: subjectsQuery.isLoading,
      progress,
      loadingProgress: progressQuery.isLoading,
      refetchProgress: progressQuery.refetch,
      isProgressRefetching: progressQuery.isRefetching,
      currentMidtermId,
      currentMidtermName,
    }),
    [
      access,
      classId,
      subjectsQuery.data,
      subjectsQuery.isLoading,
      progress,
      progressQuery.isLoading,
      progressQuery.refetch,
      progressQuery.isRefetching,
      currentMidtermId,
      currentMidtermName,
    ],
  );
}
