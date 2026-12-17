'use client';

import {
  analyticsService,
  useAdminAttemptDetail,
  useAllAttempts,
  useAssignments,
  useDeleteAttempt,
  useExtendAttempt,
  useReviewAttemptResponse,
  useVoidAttempt,
} from 'app-frontend';
import type { Id } from 'app-shared';
import { ChevronLeft, ChevronRight, Download, ShieldAlert, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { fieldControlClassName, Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDate, formatDuration, formatPercent, initials } from '@/lib/format';

type AttemptDetail = NonNullable<ReturnType<typeof useAdminAttemptDetail>['data']>;
type GradedResponse = AttemptDetail['responses'][number];
type ReviewMutation = ReturnType<typeof useReviewAttemptResponse>;

const RESPONSE_PAGE_SIZE = 25;

const QUESTION_KIND_LABELS: Record<string, string> = {
  mcq: 'MCQs',
  short_answer: 'Short Q/A',
  long_answer: 'Long Q/A',
};

function questionKindLabel(response: GradedResponse) {
  const kind = response.questionKind ?? 'mcq';
  return QUESTION_KIND_LABELS[kind] ?? kind.replaceAll('_', ' ');
}

function isWrittenResponse(response: GradedResponse) {
  const kind = String(response.questionKind ?? 'mcq');
  return kind !== 'mcq' && kind !== 'multiple_choice';
}

function safeExportFilename(status: string, includeVoided: boolean): string {
  const parts = [
    'physics-attempts',
    new Date().toISOString().slice(0, 10),
    status.replace(/[^a-z0-9_-]/gi, ''),
    includeVoided ? 'voided' : '',
  ].filter(Boolean);
  return `${parts.join('-')}.csv`;
}

function WrittenResponseCard({
  response,
  attemptId,
  review,
  number,
}: {
  response: GradedResponse;
  attemptId: Id;
  review: ReviewMutation;
  number: number;
}) {
  const [marks, setMarks] = useState(String(response.awardedMarks ?? 0));
  const [feedback, setFeedback] = useState(response.feedback ?? '');
  const pending = response.gradingStatus === 'pending_review';
  const parsedMarks = Number(marks);
  const marksValid =
    marks.trim() !== '' && Number.isFinite(parsedMarks) && parsedMarks >= 0 && parsedMarks <= 100;

  return (
    <div className="space-y-3 rounded-lg border border-border p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="min-w-0 flex-1 text-sm font-medium">
          <span className="mr-1 text-muted-foreground">{number}.</span>
          {response.prompt}
        </p>
        <div className="flex flex-wrap gap-1">
          <Badge variant="muted">{questionKindLabel(response)}</Badge>
          {pending ? (
            <Badge variant="warning">Pending review</Badge>
          ) : (
            <Badge variant={response.isCorrect ? 'success' : 'destructive'}>
              {response.isCorrect ? 'Correct' : 'Wrong'}
            </Badge>
          )}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">Student answer</p>
          <p className="min-h-10 whitespace-pre-wrap rounded-lg bg-muted p-2 text-sm">
            {response.answerText?.trim() || '—'}
          </p>
        </div>
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">Expected answer</p>
          <p className="min-h-10 whitespace-pre-wrap rounded-lg bg-muted p-2 text-sm">
            {response.expectedAnswer?.trim() || '—'}
          </p>
        </div>
      </div>

      {response.feedback && (
        <p className="rounded-lg bg-primary-soft p-2 text-xs text-primary">
          Feedback: {response.feedback}
        </p>
      )}

      {pending ? (
        <form
          className="flex flex-col gap-2 sm:flex-row sm:items-end"
          onSubmit={(event) => {
            event.preventDefault();
            if (!marksValid || review.isPending) return;
            review.mutate({
              attemptId,
              body: {
                awardedMarks: parsedMarks,
                questionId: response.questionId,
                ...(feedback.trim() ? { feedback: feedback.trim() } : {}),
              },
            });
          }}
        >
          <label
            htmlFor={`review-marks-${response.questionId}`}
            className="flex flex-col gap-1 text-xs text-muted-foreground"
          >
            Marks (0–100)
            <Input
              id={`review-marks-${response.questionId}`}
              type="number"
              min={0}
              max={100}
              step={1}
              value={marks}
              onChange={(event) => setMarks(event.target.value)}
              aria-label={`Marks out of 100 for answer ${number}`}
              className="h-11 w-full sm:w-28"
            />
          </label>
          <label
            htmlFor={`review-feedback-${response.questionId}`}
            className="flex min-w-0 flex-1 flex-col gap-1 text-xs text-muted-foreground"
          >
            Feedback (optional)
            <Input
              id={`review-feedback-${response.questionId}`}
              value={feedback}
              maxLength={500}
              onChange={(event) => setFeedback(event.target.value)}
              placeholder="Add guidance for the student"
              aria-label={`Feedback for answer ${number}`}
              className="h-11 w-full"
            />
          </label>
          <Button
            type="submit"
            size="sm"
            className="min-h-11 sm:self-end"
            disabled={!marksValid || review.isPending}
          >
            {review.isPending ? 'Saving…' : 'Save review'}
          </Button>
          {review.isError && (
            <p className="text-xs text-destructive" role="alert">
              Could not save the review. Please try again.
            </p>
          )}
        </form>
      ) : (
        <p className="text-xs text-muted-foreground">
          Awarded marks:{' '}
          <span className="font-semibold text-foreground">{response.awardedMarks}/100</span>
        </p>
      )}
    </div>
  );
}

export function AdminAttempts() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<'' | 'in_progress' | 'submitted'>('');
  const [includeVoided, setIncludeVoided] = useState(false);
  const [needsReview, setNeedsReview] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [responsePage, setResponsePage] = useState(1);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');

  // Assignment titles make it obvious which quiz an attempt answers, including
  // the assignment's own scope coming back through the attempt row.
  const { data: assignmentList = [] } = useAssignments();
  const assignmentTitles = new Map(
    assignmentList.map((assignment) => [assignment.id, assignment.title]),
  );

  const { data, isLoading } = useAllAttempts({
    page,
    limit: 15,
    ...(status ? { status } : {}),
    includeVoided,
  });
  const { data: detail, isLoading: loadingDetail } = useAdminAttemptDetail(detailId ?? '');
  const extend = useExtendAttempt();
  const voidAttempt = useVoidAttempt();
  const deleteAttempt = useDeleteAttempt();
  const review = useReviewAttemptResponse();

  useEffect(() => {
    if (!detailId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDetailId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [detailId]);

  const attempts = needsReview
    ? (data?.data ?? []).filter((attempt) => (attempt.pendingReviewCount ?? 0) > 0)
    : (data?.data ?? []);
  const responses = detail?.responses ?? [];
  const totalResponsePages = Math.max(1, Math.ceil(responses.length / RESPONSE_PAGE_SIZE));
  const visibleResponses = responses.slice(
    (responsePage - 1) * RESPONSE_PAGE_SIZE,
    responsePage * RESPONSE_PAGE_SIZE,
  );

  async function exportCsv() {
    setExporting(true);
    setExportError('');
    let objectUrl: string | undefined;
    try {
      const blob = await analyticsService.exportAttemptsCsv({
        ...(status ? { status } : {}),
        includeVoided,
      });
      objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = safeExportFilename(status, includeVoided);
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } catch {
      setExportError('Could not export CSV. Please try again.');
    } finally {
      if (objectUrl) {
        const urlToRevoke = objectUrl;
        window.setTimeout(() => URL.revokeObjectURL(urlToRevoke), 1000);
      }
      setExporting(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">Attempt ledger</h2>
          <p className="text-sm text-muted-foreground">
            Audit every attempt, extend a deadline or void a paper.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="min-h-11"
            disabled={exporting}
            onClick={exportCsv}
          >
            <Download /> {exporting ? 'Exporting…' : 'Export CSV'}
          </Button>
          {exportError && (
            <p className="text-xs text-destructive" role="alert">
              {exportError}
            </p>
          )}
        </div>
      </header>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-lg">All attempts</CardTitle>
            <CardDescription>
              {needsReview
                ? `${attempts.length} needs review on this page`
                : `${data?.meta.total ?? 0} matching records`}
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={status}
              onChange={(event) => {
                setStatus(event.target.value as '' | 'in_progress' | 'submitted');
                setPage(1);
              }}
              aria-label="Filter by status"
              className={fieldControlClassName}
            >
              <option value="">All statuses</option>
              <option value="in_progress">In progress</option>
              <option value="submitted">Submitted</option>
            </select>
            <Button
              variant={needsReview ? 'default' : 'outline'}
              size="sm"
              className="min-h-11"
              aria-pressed={needsReview}
              onClick={() => {
                setNeedsReview((value) => !value);
                setPage(1);
              }}
            >
              Needs review
            </Button>
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={includeVoided}
                onChange={(event) => {
                  setIncludeVoided(event.target.checked);
                  setPage(1);
                }}
                className="size-5"
              />
              Include voided
            </label>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-2">
              {[0, 1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className="h-14 w-full" />
              ))}
            </div>
          ) : attempts.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="px-3 py-2 font-medium">Student</th>
                    <th className="hidden px-3 py-2 font-medium sm:table-cell">Started</th>
                    <th className="hidden px-3 py-2 font-medium md:table-cell">Questions</th>
                    <th className="px-3 py-2 font-medium">Score</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {attempts.map((attempt) => (
                    <tr key={attempt.id} className="hover:bg-muted/50">
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2">
                          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-[10px] font-semibold">
                            {initials(attempt.student?.fullName)}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-medium">
                              {attempt.student?.fullName ?? 'Unknown'}
                            </p>
                            <p className="truncate text-xs text-muted-foreground">
                              {attempt.student?.email ?? ''}
                            </p>
                            {attempt.assignmentId ? (
                              <p className="truncate text-xs font-medium text-primary">
                                Assigned: {assignmentTitles.get(attempt.assignmentId) ?? 'quiz'}
                              </p>
                            ) : null}
                          </div>
                        </div>
                      </td>
                      <td className="hidden px-3 py-3 text-muted-foreground sm:table-cell">
                        {formatDate(attempt.startedAt)}
                      </td>
                      <td className="hidden px-3 py-3 md:table-cell">{attempt.questionCount}</td>
                      <td className="px-3 py-3">{formatPercent(attempt.percentage)}</td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap gap-1">
                          {attempt.voidedAt && <Badge variant="muted">Voided</Badge>}
                          {Boolean(attempt.pendingReviewCount) && (
                            <Badge variant="warning">
                              {attempt.pendingReviewCount} needs review
                            </Badge>
                          )}
                          <Badge variant={attempt.status === 'submitted' ? 'success' : 'warning'}>
                            {attempt.status.replace('_', ' ')}
                          </Badge>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="min-h-11"
                          onClick={() => {
                            setResponsePage(1);
                            setDetailId(attempt.id);
                          }}
                        >
                          Open
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="py-12 text-center text-sm text-muted-foreground">
              No attempts match these filters.
            </p>
          )}

          {data && data.meta.totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-4 text-sm text-muted-foreground">
              <span>
                Page {data.meta.page} of {data.meta.totalPages}
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="min-h-11"
                  disabled={!data.meta.hasPrevPage}
                  onClick={() => setPage((v) => v - 1)}
                >
                  <ChevronLeft /> Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="min-h-11"
                  disabled={!data.meta.hasNextPage}
                  onClick={() => setPage((v) => v + 1)}
                >
                  Next <ChevronRight />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {detailId && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-foreground/40 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur-sm sm:p-4">
          <Card
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-attempt-detail-title"
            className="mx-auto max-w-3xl"
          >
            <CardHeader className="sticky top-0 z-10 flex-row items-center justify-between gap-2 rounded-t-xl border-b border-border bg-card px-3 py-3 sm:px-5 sm:py-4">
              <div className="min-w-0">
                <CardTitle id="admin-attempt-detail-title" className="text-lg">
                  Attempt detail
                </CardTitle>
                <CardDescription>
                  {detail?.student?.fullName ?? 'Student'} ·{' '}
                  {detail?.attempt
                    ? `${formatDuration(detail.attempt.durationSeconds)} · ${formatPercent(detail.attempt.percentage)}`
                    : 'Loading…'}
                  {Boolean(detail?.attempt?.pendingReviewCount) && (
                    <>
                      {' · '}
                      <span className="text-warning">
                        {detail?.attempt?.pendingReviewCount} needs review
                      </span>
                    </>
                  )}
                </CardDescription>
              </div>
              <Button
                variant="outline"
                size="icon"
                className="min-h-11 min-w-11 shrink-0"
                onClick={() => setDetailId(null)}
                aria-label="Close detail"
              >
                <X />
              </Button>
            </CardHeader>
            <CardContent className="space-y-5 pb-[calc(1rem+env(safe-area-inset-bottom))]">
              {loadingDetail ? (
                [0, 1, 2].map((i) => <Skeleton key={i} className="h-20 w-full" />)
              ) : detail ? (
                <>
                  {detail.attempt.status === 'in_progress' && !detail.attempt.voidedAt && (
                    <div className="flex flex-col gap-3 rounded-lg border border-primary/20 bg-primary-soft p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="text-sm font-medium">Extend this live attempt</p>
                        <p className="text-xs text-muted-foreground">
                          Give the student 10 more minutes.
                        </p>
                      </div>
                      <Button
                        size="sm"
                        className="min-h-11"
                        disabled={extend.isPending}
                        onClick={() => extend.mutate({ attemptId: detailId, dto: { minutes: 10 } })}
                      >
                        Extend 10 minutes
                      </Button>
                    </div>
                  )}

                  {!detail.attempt.voidedAt && (
                    <div className="space-y-2 rounded-lg border border-destructive/20 bg-destructive-soft p-4">
                      <p className="flex items-center gap-2 text-sm font-medium text-destructive">
                        <ShieldAlert className="size-4" /> Void this attempt
                      </p>
                      <Input
                        value={voidReason}
                        onChange={(event) => setVoidReason(event.target.value)}
                        placeholder="Reason (optional, min 3 characters if provided)"
                        aria-label="Void reason"
                        className="h-11"
                      />
                      <Button
                        variant="destructive"
                        size="sm"
                        className="min-h-11"
                        disabled={voidAttempt.isPending}
                        onClick={() => {
                          voidAttempt.mutate(
                            {
                              attemptId: detailId,
                              dto: voidReason.trim() ? { reason: voidReason.trim() } : {},
                            },
                            { onSuccess: () => setVoidReason('') },
                          );
                        }}
                      >
                        Void attempt
                      </Button>
                    </div>
                  )}

                  {detail.attempt.voidedAt && (
                    <p className="rounded-lg bg-muted p-3 text-sm">
                      Voided: {detail.attempt.voidReason ?? 'No reason provided'}
                    </p>
                  )}

                  <div className="flex flex-col gap-3 rounded-lg border border-destructive/20 bg-destructive-soft p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="text-sm font-medium text-destructive">Delete this attempt</p>
                      <p className="text-xs text-muted-foreground">
                        Remove the attempt and all its answers permanently. This cannot be undone.
                      </p>
                    </div>
                    <Button
                      variant="destructive"
                      size="sm"
                      className="min-h-11"
                      disabled={deleteAttempt.isPending}
                      onClick={() => {
                        if (
                          !window.confirm(
                            'Delete this attempt permanently? Its answers will also be removed. This cannot be undone.',
                          )
                        ) {
                          return;
                        }
                        deleteAttempt.mutate(detailId, {
                          onSuccess: () => setDetailId(null),
                        });
                      }}
                    >
                      <Trash2 /> Delete attempt
                    </Button>
                  </div>

                  <div className="space-y-2">
                    <h3 className="text-sm font-semibold">Responses</h3>
                    {visibleResponses.map((response, index) =>
                      isWrittenResponse(response) ? (
                        <WrittenResponseCard
                          key={`${detailId}-${response.questionId}`}
                          response={response}
                          attemptId={detailId}
                          review={review}
                          number={(responsePage - 1) * RESPONSE_PAGE_SIZE + index + 1}
                        />
                      ) : (
                        <div
                          key={`${detailId}-${response.questionId}`}
                          className="rounded-lg border border-border p-3"
                        >
                          <div className="mb-1 flex items-start justify-between gap-3">
                            <p className="text-sm font-medium">{response.prompt}</p>
                            <Badge variant={response.isCorrect ? 'success' : 'destructive'}>
                              {response.isCorrect ? 'Correct' : 'Wrong'}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            Correct: {String.fromCharCode(65 + response.correctOption)} · Selected:{' '}
                            {response.selectedOption === null
                              ? '—'
                              : String.fromCharCode(65 + response.selectedOption)}
                          </p>
                        </div>
                      ),
                    )}
                    {!responses.length && (
                      <p className="text-sm text-muted-foreground">No responses recorded.</p>
                    )}
                    {totalResponsePages > 1 && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3 text-sm text-muted-foreground">
                        <span>
                          Responses{' '}
                          {Math.min((responsePage - 1) * RESPONSE_PAGE_SIZE + 1, responses.length)}–
                          {Math.min(responsePage * RESPONSE_PAGE_SIZE, responses.length)} of{' '}
                          {responses.length}
                          {' · '}Page {responsePage} of {totalResponsePages}
                        </span>
                        <div className="flex gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            className="min-h-11"
                            disabled={responsePage <= 1}
                            onClick={() => setResponsePage((value) => Math.max(1, value - 1))}
                          >
                            <ChevronLeft /> Previous
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="min-h-11"
                            disabled={responsePage >= totalResponsePages}
                            onClick={() =>
                              setResponsePage((value) => Math.min(totalResponsePages, value + 1))
                            }
                          >
                            Next <ChevronRight />
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Could not load this attempt.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
