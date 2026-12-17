'use client';

import { useAssignmentSubmissions, useDeleteSubmission } from 'app-frontend';
import type { QuizAssignment } from 'app-shared';
import { FileText, Inbox, Trash2, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { fieldControlClassName } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDate } from '@/lib/format';

function formatBytes(size: number | null | undefined): string {
  if (size == null) return '—';
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

/** Admin review list for file assignments: pick a class and assignment, then open student files. */
export function FileSubmissionsReview({ assignments }: { assignments: QuizAssignment[] }) {
  const fileAssignments = useMemo(
    () => assignments.filter((item) => (item.assignmentType ?? 'quiz') === 'file_assignment'),
    [assignments],
  );
  const classes = useMemo(() => {
    const map = new Map<string, string>();
    for (const assignment of fileAssignments) {
      map.set(assignment.classId, assignment.className ?? 'Class');
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [fileAssignments]);

  const [classId, setClassId] = useState('');
  const [assignmentId, setAssignmentId] = useState('');
  const activeClassId = classId || classes[0]?.id || '';
  const classAssignments = fileAssignments.filter((item) => item.classId === activeClassId);
  const activeAssignmentId = classAssignments.some((item) => item.id === assignmentId)
    ? assignmentId
    : (classAssignments[0]?.id ?? '');
  const submissionsQuery = useAssignmentSubmissions(activeAssignmentId || null);
  const deleteSubmission = useDeleteSubmission();
  const submissions = submissionsQuery.data ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <Users className="size-5 text-primary" /> Student file submissions
        </CardTitle>
        <CardDescription>
          Choose a class and file assignment to see which students uploaded a file and open it.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {classes.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No file assignments exist yet. Create one above to collect student files.
          </p>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-sm text-muted-foreground">
                <span>Class</span>
                <select
                  className={fieldControlClassName}
                  value={activeClassId}
                  onChange={(event) => {
                    setClassId(event.target.value);
                    setAssignmentId('');
                  }}
                >
                  {classes.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-sm text-muted-foreground">
                <span>Assignment</span>
                <select
                  className={fieldControlClassName}
                  value={activeAssignmentId}
                  onChange={(event) => setAssignmentId(event.target.value)}
                  disabled={classAssignments.length === 0}
                >
                  {classAssignments.length === 0 ? (
                    <option value="">No file assignments in this class</option>
                  ) : (
                    classAssignments.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.title}
                      </option>
                    ))
                  )}
                </select>
              </label>
            </div>

            {!activeAssignmentId ? (
              <p className="text-sm text-muted-foreground">
                This class has no file assignments yet.
              </p>
            ) : submissionsQuery.isLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-16 w-full rounded-lg" />
                <Skeleton className="h-16 w-full rounded-lg" />
              </div>
            ) : submissionsQuery.isError ? (
              <p role="alert" className="text-sm text-destructive">
                Could not load student submissions for this assignment.
              </p>
            ) : submissions.length === 0 ? (
              <div className="flex flex-col items-center gap-1.5 rounded-xl border border-dashed border-border px-4 py-8 text-center">
                <Inbox className="size-5 text-muted-foreground" aria-hidden />
                <p className="text-sm font-medium">No student files uploaded yet.</p>
                <p className="text-sm text-muted-foreground">
                  When a student uploads a file for this assignment it appears here.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-border rounded-xl border border-border">
                {submissions.map((submission) => (
                  <li key={submission.id} className="flex flex-wrap items-center gap-3 px-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">
                        {submission.studentName?.trim() || submission.studentEmail || 'Student'}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {submission.studentEmail || 'No email'} ·{' '}
                        {submission.fileName ?? 'No file uploaded'} ·{' '}
                        {formatBytes(submission.fileSizeBytes)}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {submission.submittedAt
                          ? `Submitted ${formatDate(submission.submittedAt)}`
                          : 'Draft — not submitted yet'}
                      </p>
                    </div>
                    <Badge
                      variant={submission.status === 'submitted' ? 'success' : 'muted'}
                      size="sm"
                    >
                      {submission.status === 'submitted' ? 'Submitted' : 'Draft'}
                    </Badge>
                    {submission.fileUrl ? (
                      <a
                        href={submission.fileUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-border bg-surface px-3 text-xs font-medium text-primary hover:bg-primary-soft"
                      >
                        <FileText className="size-3.5" aria-hidden /> Open file
                      </a>
                    ) : (
                      <span className="text-xs text-muted-foreground">No file</span>
                    )}
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-9 text-destructive"
                      aria-label="Delete submission"
                      disabled={deleteSubmission.isPending}
                      onClick={() => {
                        if (
                          !window.confirm(
                            'Delete this submission and its uploaded file permanently? This cannot be undone.',
                          )
                        ) {
                          return;
                        }
                        deleteSubmission.mutate(submission.id);
                      }}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
