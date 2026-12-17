'use client';

import { useAssignmentSubmissions, useDeleteSubmission, usePaperSubmission } from 'app-frontend';
import type { QuizAssignment } from 'app-shared';
import { FileImage, Inbox, Loader2, PenLine, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { fieldControlClassName } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDate } from '@/lib/format';
import { PaperAnnotator } from './paper-annotator';

/**
 * Instructor review of scanned/non-MCQ papers: pick an assignment that accepts
 * uploads, pick a student, then mark mistakes directly on each page.
 */
export function PaperReview({ assignments }: { assignments: QuizAssignment[] }) {
  const paperAssignments = assignments.filter((assignment) => assignment.paperUploadEnabled);
  const [assignmentId, setAssignmentId] = useState('');
  const [submissionId, setSubmissionId] = useState<string | null>(null);

  const activeAssignmentId = assignmentId || paperAssignments[0]?.id || '';
  const submissionsQuery = useAssignmentSubmissions(activeAssignmentId || null);
  const detailQuery = usePaperSubmission(submissionId);
  const deleteSubmission = useDeleteSubmission();

  const submissions = submissionsQuery.data ?? [];
  const detail = detailQuery.data;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <PenLine className="size-5 text-primary" /> Paper submissions
        </CardTitle>
        <CardDescription>
          Non-MCQ papers students photographed and uploaded. Draw on a page to mark a mistake; the
          student sees your marks immediately.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {paperAssignments.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No assignment accepts paper uploads yet. Enable “Paper uploads” on an assignment above
            to collect written answers.
          </p>
        ) : (
          <>
            <label className="flex max-w-md flex-col gap-1 text-sm text-muted-foreground">
              <span>Assignment</span>
              <select
                value={activeAssignmentId}
                onChange={(event) => {
                  setAssignmentId(event.target.value);
                  setSubmissionId(null);
                }}
                className={fieldControlClassName}
              >
                {paperAssignments.map((assignment) => (
                  <option key={assignment.id} value={assignment.id}>
                    {assignment.title}
                    {assignment.className ? ` · ${assignment.className}` : ''}
                  </option>
                ))}
              </select>
            </label>

            <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[19rem_minmax(0,1fr)]">
              <div className="min-w-0 rounded-xl border border-border">
                {submissionsQuery.isLoading ? (
                  <div className="space-y-2 p-3">
                    <Skeleton className="h-14 w-full rounded-lg" />
                    <Skeleton className="h-14 w-full rounded-lg" />
                  </div>
                ) : submissionsQuery.isError ? (
                  <p className="p-3 text-sm text-destructive">
                    Could not load submissions for this assignment.
                  </p>
                ) : submissions.length === 0 ? (
                  <div className="flex flex-col items-center gap-1.5 px-4 py-8 text-center">
                    <Inbox className="size-5 text-muted-foreground" aria-hidden />
                    <p className="text-sm font-medium">No papers uploaded yet.</p>
                    <p className="text-sm text-muted-foreground">
                      Students see the upload panel on their Assignments page.
                    </p>
                  </div>
                ) : (
                  <ul className="max-h-[32rem] divide-y divide-border overflow-y-auto">
                    {submissions.map((submission) => {
                      const active = submission.id === submissionId;
                      return (
                        <li key={submission.id}>
                          <button
                            type="button"
                            onClick={() => setSubmissionId(submission.id)}
                            aria-pressed={active}
                            className={`flex w-full flex-col gap-1 px-3 py-2.5 text-left transition-colors ${
                              active ? 'bg-primary-soft/60' : 'hover:bg-muted/50'
                            }`}
                          >
                            <span className="flex min-w-0 items-center justify-between gap-2">
                              <span className="min-w-0 truncate text-sm font-medium">
                                {submission.studentName?.trim() ||
                                  submission.studentEmail ||
                                  'Student'}
                              </span>
                              <Badge
                                variant={submission.status === 'submitted' ? 'success' : 'muted'}
                                size="sm"
                              >
                                {submission.status === 'submitted' ? 'Submitted' : 'Draft'}
                              </Badge>
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {(() => {
                                const count = submission.pageCount ?? submission.pages.length;
                                return `${count} page${count === 1 ? '' : 's'}`;
                              })()} ·{' '}
                              {submission.submittedAt
                                ? `submitted ${formatDate(submission.submittedAt)}`
                                : 'not submitted'}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <div className="min-w-0">
                {!submissionId ? (
                  <div className="flex min-h-48 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border p-6 text-center">
                    <FileImage className="size-5 text-muted-foreground" aria-hidden />
                    <p className="text-sm font-medium">Choose a student to review their paper.</p>
                    <p className="text-sm text-muted-foreground">
                      Pages open at full width so you can draw on them with the pencil.
                    </p>
                  </div>
                ) : detailQuery.isLoading ? (
                  <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
                    <Loader2 className="size-4 animate-spin" aria-hidden /> Loading the paper…
                  </div>
                ) : detailQuery.isError || !detail ? (
                  <p className="p-4 text-sm text-destructive">
                    Could not load this paper. Try another submission.
                  </p>
                ) : detail.pages.length === 0 ? (
                  <p className="p-4 text-sm text-muted-foreground">
                    This student has not uploaded any pages yet.
                  </p>
                ) : (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="min-w-0 flex-1 truncate text-sm font-medium">
                        {detail.studentName?.trim() || detail.studentEmail || 'Student'}
                      </p>
                      <Badge
                        variant={detail.status === 'submitted' ? 'success' : 'muted'}
                        size="sm"
                      >
                        {detail.status === 'submitted' ? 'Submitted' : 'Draft'}
                      </Badge>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-9 text-destructive"
                        aria-label="Delete submission"
                        disabled={deleteSubmission.isPending}
                        onClick={() => {
                          if (
                            !window.confirm(
                              'Delete this submission and its uploaded files permanently? This cannot be undone.',
                            )
                          ) {
                            return;
                          }
                          deleteSubmission.mutate(detail.id, {
                            onSuccess: () => setSubmissionId(null),
                          });
                        }}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                    {detail.pages.map((page) => (
                      <details
                        key={page.id}
                        open={page.pageIndex === 0}
                        className="rounded-xl border border-border"
                      >
                        <summary className="cursor-pointer list-none px-3 py-2 text-sm font-medium [&::-webkit-details-marker]:hidden">
                          Page {page.pageIndex + 1}
                          {page.annotations.strokes.length > 0
                            ? ` · ${page.annotations.strokes.length} mark${
                                page.annotations.strokes.length === 1 ? '' : 's'
                              }`
                            : ''}
                        </summary>
                        <div className="border-t border-border p-3">
                          <PaperAnnotator page={page} />
                        </div>
                      </details>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
