"use client";

import { useMe, useMidterms, useMyProgress, useSubjects } from "app-frontend";

/**
 * One server-resolved scope shared by every workspace page.
 *
 * The current midterm is admin-configured: the progress report wins, then the
 * active midterm assigned to the student's class. Pages never invent scope
 * from the URL.
 */
export function useWorkspaceScope() {
  const me = useMe();
  const profile = me.data;
  const classId = profile?.classId ?? undefined;

  const subjectsQuery = useSubjects(classId);
  const midtermsQuery = useMidterms(classId ? { classId } : {}, Boolean(classId));
  const progressQuery = useMyProgress();

  const midterms = midtermsQuery.data ?? [];
  const progress = progressQuery.data;
  const currentMidtermId =
    progress?.currentMidtermId ?? midterms.find((midterm) => midterm.isActive)?.id ?? "";
  const currentMidtermName =
    progress?.currentMidtermName ??
    midterms.find((midterm) => midterm.id === currentMidtermId)?.name ??
    "Current midterm";

  return {
    profile,
    loadingProfile: me.isLoading,
    classId,
    subjects: subjectsQuery.data ?? [],
    loadingSubjects: subjectsQuery.isLoading,
    midterms,
    loadingMidterms: midtermsQuery.isLoading,
    progress,
    loadingProgress: progressQuery.isLoading,
    currentMidtermId,
    currentMidtermName,
    /** True when a signed-in student still has no class assigned. */
    needsClass: Boolean(profile && profile.role === "student" && !profile.classId),
  };
}

/** CSV scope for /practice and /test deep links. */
export function scopeHref(
  path: string,
  { subjectIds, midtermId }: { subjectIds?: string[]; midtermId?: string } = {},
): string {
  const params = new URLSearchParams();
  const ids = [...new Set((subjectIds ?? []).filter(Boolean))];
  if (ids.length) params.set("subjectId", ids.join(","));
  if (midtermId) params.set("midtermId", midtermId);
  const search = params.toString();
  return search ? `${path}?${search}` : path;
}
