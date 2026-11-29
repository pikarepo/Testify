"use client";

import {
  getApiBaseUrl,
  useAdminAttemptDetail,
  useAllAttempts,
  useExtendAttempt,
  useVoidAttempt,
} from "app-frontend";
import { ChevronLeft, ChevronRight, Download, ShieldAlert, X } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate, formatDuration, formatPercent, initials } from "@/lib/format";
import { cn } from "@/lib/utils";

export function AdminAttempts() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<"" | "in_progress" | "submitted">("");
  const [includeVoided, setIncludeVoided] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [voidReason, setVoidReason] = useState("");

  const { data, isLoading } = useAllAttempts({
    page,
    limit: 15,
    ...(status ? { status } : {}),
    includeVoided,
  });
  const { data: detail, isLoading: loadingDetail } = useAdminAttemptDetail(detailId ?? "");
  const extend = useExtendAttempt();
  const voidAttempt = useVoidAttempt();

  const filters = new URLSearchParams();
  if (status) filters.set("status", status);
  if (includeVoided) filters.set("includeVoided", "true");
  const exportUrl = `${getApiBaseUrl()}/analytics/export.csv${filters.size ? `?${filters}` : ""}`;

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">Attempt ledger</h2>
          <p className="text-sm text-muted-foreground">
            Audit every attempt, extend a deadline or void a paper.
          </p>
        </div>
        <a href={exportUrl} className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
          <Download /> Export CSV
        </a>
      </header>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-lg">All attempts</CardTitle>
            <CardDescription>{data?.meta.total ?? 0} matching records</CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={status}
              onChange={(event) => {
                setStatus(event.target.value as "" | "in_progress" | "submitted");
                setPage(1);
              }}
              aria-label="Filter by status"
              className="h-10 rounded-md border border-input bg-surface px-3 text-sm"
            >
              <option value="">All statuses</option>
              <option value="in_progress">In progress</option>
              <option value="submitted">Submitted</option>
            </select>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={includeVoided}
                onChange={(event) => {
                  setIncludeVoided(event.target.checked);
                  setPage(1);
                }}
                className="size-4 accent-[var(--color-primary)]"
              />
              Include voided
            </label>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-2">
              {[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-14 w-full" />)}
            </div>
          ) : data?.data.length ? (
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
                  {data.data.map((attempt) => (
                    <tr key={attempt.id} className="hover:bg-muted/50">
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2">
                          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-[10px] font-semibold">
                            {initials(attempt.student?.fullName)}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-medium">
                              {attempt.student?.fullName ?? "Unknown"}
                            </p>
                            <p className="truncate text-xs text-muted-foreground">
                              {attempt.student?.email ?? ""}
                            </p>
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
                          <Badge variant={attempt.status === "submitted" ? "success" : "warning"}>
                            {attempt.status.replace("_", " ")}
                          </Badge>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right">
                        <Button variant="ghost" size="sm" onClick={() => setDetailId(attempt.id)}>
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
              <span>Page {data.meta.page} of {data.meta.totalPages}</span>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={!data.meta.hasPrevPage} onClick={() => setPage((v) => v - 1)}>
                  <ChevronLeft /> Previous
                </Button>
                <Button variant="outline" size="sm" disabled={!data.meta.hasNextPage} onClick={() => setPage((v) => v + 1)}>
                  Next <ChevronRight />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {detailId && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-foreground/40 p-3 backdrop-blur-sm sm:p-4">
          <Card className="mx-auto max-w-3xl">
            <CardHeader className="flex-row items-center justify-between gap-2">
              <div className="min-w-0">
                <CardTitle className="text-lg">Attempt detail</CardTitle>
                <CardDescription>
                  {detail?.student?.fullName ?? "Student"} ·{" "}
                  {detail?.attempt
                    ? `${formatDuration(detail.attempt.durationSeconds)} · ${formatPercent(detail.attempt.percentage)}`
                    : "Loading…"}
                </CardDescription>
              </div>
              <Button variant="ghost" size="icon" onClick={() => setDetailId(null)} aria-label="Close detail">
                <X />
              </Button>
            </CardHeader>
            <CardContent className="space-y-5">
              {loadingDetail ? (
                [0, 1, 2].map((i) => <Skeleton key={i} className="h-20 w-full" />)
              ) : detail ? (
                <>
                  {detail.attempt.status === "in_progress" && !detail.attempt.voidedAt && (
                    <div className="flex flex-col gap-3 rounded-lg border border-primary/20 bg-primary-soft p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="text-sm font-medium">Extend this live attempt</p>
                        <p className="text-xs text-muted-foreground">
                          Give the student 10 more minutes.
                        </p>
                      </div>
                      <Button
                        size="sm"
                        disabled={extend.isPending}
                        onClick={() =>
                          extend.mutate({ attemptId: detailId, dto: { minutes: 10 } })
                        }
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
                      />
                      <Button
                        variant="destructive"
                        size="sm"
                        disabled={voidAttempt.isPending}
                        onClick={() => {
                          voidAttempt.mutate(
                            {
                              attemptId: detailId,
                              dto: voidReason.trim() ? { reason: voidReason.trim() } : {},
                            },
                            { onSuccess: () => setVoidReason("") },
                          );
                        }}
                      >
                        Void attempt
                      </Button>
                    </div>
                  )}

                  {detail.attempt.voidedAt && (
                    <p className="rounded-lg bg-muted p-3 text-sm">
                      Voided: {detail.attempt.voidReason ?? "No reason provided"}
                    </p>
                  )}

                  <div className="space-y-2">
                    <h3 className="text-sm font-semibold">Responses</h3>
                    {detail.responses.map((response) => (
                      <div key={response.questionId} className="rounded-lg border border-border p-3">
                        <div className="mb-1 flex items-start justify-between gap-3">
                          <p className="text-sm font-medium">{response.prompt}</p>
                          <Badge variant={response.isCorrect ? "success" : "destructive"}>
                            {response.isCorrect ? "Correct" : "Wrong"}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          Correct: {String.fromCharCode(65 + response.correctOption)} · Selected:{" "}
                          {response.selectedOption === null
                            ? "—"
                            : String.fromCharCode(65 + response.selectedOption)}
                        </p>
                      </div>
                    ))}
                    {!detail.responses.length && (
                      <p className="text-sm text-muted-foreground">No responses recorded.</p>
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
