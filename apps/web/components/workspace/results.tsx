"use client";

import { useAttemptDetail, useMyAttempts, useMyReport } from "app-frontend";
import {
  BarChart3,
  Check,
  Clock3,
  ListChecks,
  Target,
  Trophy,
  X,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { focusRing } from "@/components/workspace/primitives";
import { formatDate, formatDuration, formatPercent } from "@/lib/format";
import { useSignedIn } from "@/lib/use-auth-view";
import { cn } from "@/lib/utils";
import { AccessGate, Empty, Kpi, KpiRow, Panel, Segmented, WorkspacePage } from "./ui";

type Filter = "all" | "graded" | "voided";

export function ResultsPage() {
  const signedIn = useSignedIn();
  const { data: report, isLoading: loadingReport } = useMyReport();
  const { data: attempts = [], isLoading: loadingAttempts } = useMyAttempts();
  const [filter, setFilter] = useState<Filter>("all");
  const [selectedId, setSelectedId] = useState("");

  const filtered = attempts.filter((attempt) => {
    if (filter === "voided") return Boolean(attempt.voidedAt);
    if (filter === "graded") return !attempt.voidedAt;
    return true;
  });
  // Derived, not synced: a removed/voided attempt simply falls back to the first row.
  const effectiveId =
    (selectedId && filtered.some((attempt) => attempt.id === selectedId) ? selectedId : "") ||
    filtered[0]?.id ||
    "";
  const { data: detail, isLoading: loadingDetail } = useAttemptDetail(effectiveId);

  if (!signedIn) {
    return (
      <AccessGate
        title="Sign in to view results"
        description="Every graded attempt, its breakdown and per-question review live here."
        action="signin"
      />
    );
  }

  const totals = report?.totals;
  const attempt = detail?.attempt;
  const responses = detail?.responses ?? [];

  return (
    <WorkspacePage
      icon={BarChart3}
      title="Results"
      description="Attempt history with a per-question review of every response."
      meta={
        <Badge variant="primary" size="sm">
          {attempts.length} attempts
        </Badge>
      }
      actions={
        <Link href="/test" className={cn(buttonVariants({ size: "sm" }), "min-h-10 sm:min-h-8.5")}>
          Take a graded test
        </Link>
      }
    >
      <KpiRow>
        <Kpi label="Attempts" value={totals?.attempts ?? 0} icon={ListChecks} loading={loadingReport} />
        <Kpi
          label="Accuracy"
          value={formatPercent(totals?.accuracy ?? 0)}
          icon={Target}
          tone="success"
          loading={loadingReport}
        />
        <Kpi
          label="Best score"
          value={formatPercent(totals?.bestScore ?? 0)}
          icon={Trophy}
          tone="warning"
          loading={loadingReport}
        />
        <Kpi
          label="Study time"
          value={formatDuration(totals?.totalTimeSeconds ?? 0)}
          icon={Clock3}
          tone="muted"
          loading={loadingReport}
        />
      </KpiRow>

      <div className="grid min-w-0 items-start gap-3.5 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] xl:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <Panel
          title="Attempts"
          description="Select an attempt to review it."
          count={filtered.length}
          flush
          actions={
            <Segmented
              value={filter}
              onChange={(value) => {
                setFilter(value);
                setSelectedId("");
              }}
              options={[
                { value: "all", label: "All" },
                { value: "graded", label: "Graded" },
                { value: "voided", label: "Voided" },
              ]}
            />
          }
        >
          {loadingAttempts ? (
            <div className="card-body space-y-2">
              {[0, 1, 2].map((key) => (
                <div key={key} className="h-12 animate-pulse rounded-lg bg-muted" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="card-body">
              <Empty icon={BarChart3} title="No attempts in this filter." />
            </div>
          ) : (
            <ul className="max-h-[32rem] divide-y divide-border overflow-y-auto">
              {filtered.map((entry) => {
                const active = entry.id === effectiveId;
                return (
                  <li key={entry.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(entry.id)}
                      aria-pressed={active}
                      className={cn(
                        focusRing,
                        "flex w-full min-w-0 cursor-pointer items-center justify-between gap-2.5 border-s-2 border-s-transparent px-4 py-3 text-start transition-colors hover:bg-muted/45",
                        active && "border-s-primary bg-primary-soft/50",
                      )}
                    >
                      <span className="min-w-0">
                        <span className="t-body block truncate font-medium">
                          {entry.questionCount} questions
                        </span>
                        <span className="t-meta block truncate text-muted-foreground">
                          {formatDate(entry.submittedAt ?? entry.startedAt)} ·{" "}
                          {formatDuration(entry.durationSeconds)}
                        </span>
                      </span>
                      <Badge
                        variant={
                          entry.voidedAt
                            ? "muted"
                            : entry.percentage >= 50
                              ? "success"
                              : "destructive"
                        }
                        size="sm"
                        className="shrink-0"
                      >
                        {entry.voidedAt ? "Voided" : formatPercent(entry.percentage)}
                      </Badge>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel
          title={attempt ? `Attempt review · ${formatPercent(attempt.percentage)}` : "Attempt review"}
          description={
            attempt
              ? `${formatDate(attempt.submittedAt ?? attempt.startedAt)} · ${formatDuration(attempt.durationSeconds)}`
              : "Choose an attempt from the list."
          }
          flush
        >
          {!effectiveId ? (
            <div className="card-body">
              <Empty icon={ListChecks} title="No attempt selected." />
            </div>
          ) : loadingDetail ? (
            <div className="card-body space-y-2">
              {[0, 1, 2, 3].map((key) => (
                <div key={key} className="h-16 animate-pulse rounded-lg bg-muted" />
              ))}
            </div>
          ) : !attempt ? (
            <div className="card-body">
              <Empty icon={ListChecks} title="This attempt could not be loaded." />
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 divide-border border-b border-border bg-surface-muted/40 sm:grid-cols-4 sm:divide-x">
                <div className="px-4 py-3">
                  <p className="t-label">Correct</p>
                  <p className="t-body mt-0.5 font-semibold tabular-nums text-success">
                    {attempt.correctCount}
                  </p>
                </div>
                <div className="px-4 py-3">
                  <p className="t-label">Wrong</p>
                  <p className="t-body mt-0.5 font-semibold tabular-nums text-destructive">
                    {attempt.wrongCount}
                  </p>
                </div>
                <div className="px-4 py-3">
                  <p className="t-label">Unanswered</p>
                  <p className="t-body mt-0.5 font-semibold tabular-nums">{attempt.unansweredCount}</p>
                </div>
                <div className="px-4 py-3">
                  <p className="t-label">Pending review</p>
                  <p className="t-body mt-0.5 font-semibold tabular-nums">
                    {attempt.pendingReviewCount ?? 0}
                  </p>
                </div>
              </div>

              {responses.length === 0 ? (
                <div className="card-body">
                  <Empty icon={ListChecks} title="No responses recorded for this attempt." />
                </div>
              ) : (
                <ul className="divide-y divide-border">
                  {responses.map((response, index) => {
                    const written =
                      response.questionKind === "short_answer" ||
                      response.questionKind === "long_answer";
                    const pending = response.gradingStatus === "pending_review";
                    const text =
                      response.answerText?.trim() ||
                      (response.selectedOption === null
                        ? "No answer"
                        : `${String.fromCharCode(65 + response.selectedOption)}. ${
                            response.options[response.selectedOption] ?? ""
                          }`);
                    const expected = written
                      ? response.expectedAnswer || "No reference answer supplied."
                      : `${String.fromCharCode(65 + response.correctOption)}. ${
                          response.options[response.correctOption] ?? ""
                        }`;
                    return (
                      <li key={response.questionId} className="list-row space-y-2.5">
                        <div className="flex min-w-0 items-start justify-between gap-3">
                          <p dir="auto" className="t-body min-w-0 flex-1 text-pretty font-medium">
                            <span className="me-1.5 tabular-nums text-muted-foreground">
                              {index + 1}.
                            </span>
                            {response.prompt}
                          </p>
                          <Badge
                            variant={
                              pending
                                ? "warning"
                                : response.isCorrect
                                  ? "success"
                                  : "destructive"
                            }
                            size="sm"
                            className="shrink-0"
                          >
                            {pending ? (
                              "Pending"
                            ) : response.isCorrect ? (
                              <>
                                <Check className="size-3" aria-hidden /> Correct
                              </>
                            ) : (
                              <>
                                <X className="size-3" aria-hidden /> Wrong
                              </>
                            )}
                          </Badge>
                        </div>
                        <div className="grid min-w-0 gap-2 sm:grid-cols-2">
                          <p
                            dir="auto"
                            className={cn(
                              "t-meta whitespace-pre-wrap break-words rounded-xl border px-3 py-2",
                              !pending && !response.isCorrect
                                ? "border-destructive/25 bg-destructive-soft/45"
                                : "border-border bg-surface-muted/70",
                            )}
                          >
                            <span className="font-semibold text-foreground">Your answer: </span>
                            {text}
                          </p>
                          <p
                            dir="auto"
                            className="t-meta whitespace-pre-wrap break-words rounded-xl border border-success/25 bg-success-soft/60 px-3 py-2"
                          >
                            <span className="font-semibold text-foreground">Expected: </span>
                            {expected}
                          </p>
                        </div>
                        {response.feedback && (
                          <p dir="auto" className="t-meta break-words text-muted-foreground">
                            Feedback: {response.feedback}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </Panel>
      </div>

      <Panel title="Topic breakdown" description="Accuracy by topic across all graded attempts." flush>
        {(report?.byCategory ?? []).length === 0 ? (
          <div className="card-body">
            <Empty icon={Target} title="No topic data yet." />
          </div>
        ) : (
          <div className="card-body grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {(report?.byCategory ?? []).map((stat) => (
              <div
                key={stat.key}
                className="rounded-xl border border-border bg-surface-muted/35 p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <p dir="auto" className="t-meta min-w-0 truncate font-medium" title={stat.label}>
                    {stat.label}
                  </p>
                  <span className="shrink-0 text-fluid-2xs font-semibold tabular-nums">
                    {formatPercent(stat.percentage)}
                  </span>
                </div>
                <Progress
                  value={stat.percentage}
                  className="mt-2 h-1.5"
                  indicatorClassName={stat.percentage < 50 ? "bg-warning" : "bg-primary"}
                  label={`${stat.label} accuracy`}
                />
              </div>
            ))}
          </div>
        )}
      </Panel>
    </WorkspacePage>
  );
}
