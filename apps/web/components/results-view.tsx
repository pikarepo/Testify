"use client";

import {
  beginGoogleSignIn,
  useAttemptDetail,
  useMyAttempts,
  useMyReport,
  useQuizBlueprint,
} from "app-frontend";
import { Check, ChevronRight, LogIn, Trophy, X } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate, formatDuration, formatPercent } from "@/lib/format";
import { useSignedIn } from "@/lib/use-auth-view";
import { cn } from "@/lib/utils";

const gapTone: Record<string, "destructive" | "warning" | "primary" | "success"> = {
  critical: "destructive",
  weak: "warning",
  developing: "warning",
  solid: "primary",
  strong: "success",
};

export function ResultsView() {
  const signedIn = useSignedIn();
  const { data: report, isLoading } = useMyReport();
  const { data: attempts } = useMyAttempts();
  const { data: blueprint } = useQuizBlueprint();
  const [detailId, setDetailId] = useState<string | null>(null);
  const { data: detail, isLoading: loadingDetail } = useAttemptDetail(detailId ?? "");

  const categoryNames = new Map(
    (blueprint?.categories ?? []).map((category) => [category.id, category.name]),
  );

  if (!signedIn) {
    return (
      <Card className="mx-auto max-w-2xl">
        <CardContent className="flex flex-col items-center gap-5 py-12 text-center">
          <span className="grid size-14 place-items-center rounded-xl bg-primary-soft text-primary">
            <Trophy className="size-7" />
          </span>
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight">Sign in to see your results</h1>
            <p className="mx-auto max-w-md text-sm text-muted-foreground">
              Your graded attempts, concept gaps and full paper reviews live in your account.
            </p>
          </div>
          <Button size="lg" onClick={() => beginGoogleSignIn("/")}>
            <LogIn /> Sign in with Google
          </Button>
        </CardContent>
      </Card>
    );
  }

  const totals = report?.totals;

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <h1 className="text-3xl font-semibold tracking-tight">My results</h1>
        <p className="text-muted-foreground">
          Every graded attempt, broken down into concepts you can act on.
        </p>
      </header>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Attempts", value: totals ? String(totals.attempts) : "—" },
          { label: "Questions", value: totals ? String(totals.questions) : "—" },
          { label: "Accuracy", value: formatPercent(totals?.accuracy) },
          { label: "Best score", value: formatPercent(totals?.bestScore) },
        ].map((item) => (
          <Card key={item.label}>
            <CardContent className="pt-5">
              {isLoading ? (
                <Skeleton className="h-8 w-20" />
              ) : (
                <p className="text-2xl font-semibold tracking-tight">{item.value}</p>
              )}
              <p className="text-sm text-muted-foreground">{item.label}</p>
            </CardContent>
          </Card>
        ))}
      </section>

      <section className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Concepts to focus on</CardTitle>
            <CardDescription>Your weakest areas from recent attempts</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {isLoading ? (
              [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12 w-full" />)
            ) : report?.weakestConcepts?.length ? (
              report.weakestConcepts.slice(0, 5).map((concept) => (
                <div
                  key={`${concept.categoryId}-${concept.concept}`}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{concept.concept}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {concept.categoryName}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="text-sm font-medium">{formatPercent(concept.percentage)}</span>
                    <Badge variant={gapTone[concept.gapLevel] ?? "muted"}>
                      {concept.gapLevel}
                    </Badge>
                  </div>
                </div>
              ))
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No concept data yet. Complete a graded test to build your report.
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Strongest concepts</CardTitle>
            <CardDescription>Areas where you are already confident</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {isLoading ? (
              [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12 w-full" />)
            ) : report?.strongestConcepts?.length ? (
              report.strongestConcepts.slice(0, 5).map((concept) => (
                <div
                  key={`${concept.categoryId}-${concept.concept}`}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{concept.concept}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {concept.categoryName}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-medium text-success">
                    {formatPercent(concept.percentage)}
                  </span>
                </div>
              ))
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">
                Your strengths will appear after a graded test.
              </p>
            )}
          </CardContent>
        </Card>
      </section>

      <section className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Topic accuracy</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {report?.byCategory?.length ? (
              report.byCategory.map((stat) => (
                <div key={stat.key} className="space-y-1.5">
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="truncate">{stat.label}</span>
                    <span className="shrink-0 text-muted-foreground">
                      {formatPercent(stat.percentage)}
                    </span>
                  </div>
                  <Progress value={stat.percentage} />
                </div>
              ))
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">No data yet.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Difficulty breakdown</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {report?.byDifficulty?.length ? (
              report.byDifficulty.map((stat) => (
                <div key={stat.key} className="space-y-1.5">
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="capitalize">{stat.label}</span>
                    <span className="shrink-0 text-muted-foreground">
                      {formatPercent(stat.percentage)}
                    </span>
                  </div>
                  <Progress value={stat.percentage} />
                </div>
              ))
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">No data yet.</p>
            )}
          </CardContent>
        </Card>
      </section>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Attempt history</CardTitle>
          <CardDescription>Open any attempt to review every response</CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            [0, 1, 2, 3].map((i) => <Skeleton key={i} className="mb-2 h-14 w-full" />)
          ) : attempts?.length ? (
            <div className="divide-y divide-border">
              {attempts.map((attempt) => (
                <button
                  key={attempt.id}
                  type="button"
                  onClick={() => setDetailId(attempt.id)}
                  className="flex w-full items-center justify-between gap-4 py-3 text-left transition-colors hover:bg-muted/50"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      {attempt.questionCount} questions
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatDate(attempt.submittedAt ?? attempt.startedAt)} ·{" "}
                      {formatDuration(attempt.durationSeconds)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <Badge
                      variant={
                        attempt.voidedAt
                          ? "muted"
                          : attempt.percentage >= 50
                            ? "success"
                            : "destructive"
                      }
                    >
                      {attempt.voidedAt ? "Voided" : formatPercent(attempt.percentage)}
                    </Badge>
                    <ChevronRight className="size-4 text-muted-foreground" />
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No attempts yet.{" "}
              <a href="/test" className="font-medium text-primary hover:underline">
                Take a graded test
              </a>{" "}
              to get started.
            </p>
          )}
        </CardContent>
      </Card>

      {detailId && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-foreground/40 p-4 backdrop-blur-sm">
          <Card className="mx-auto max-w-3xl">
            <CardHeader className="flex-row items-center justify-between">
              <div>
                <CardTitle className="text-lg">Attempt review</CardTitle>
                <CardDescription>
                  {detail?.attempt
                    ? `${detail.attempt.correctCount} of ${detail.attempt.questionCount} correct`
                    : "Loading responses…"}
                </CardDescription>
              </div>
              <Button variant="ghost" size="icon" onClick={() => setDetailId(null)} aria-label="Close review">
                <X />
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              {loadingDetail ? (
                [0, 1, 2].map((i) => <Skeleton key={i} className="h-24 w-full" />)
              ) : detail?.responses?.length ? (
                detail.responses.map((response) => (
                  <div key={response.questionId} className="rounded-lg border border-border p-4">
                    <div className="mb-2 flex items-start justify-between gap-3">
                      <Badge variant={response.isCorrect ? "success" : "destructive"}>
                        {response.isCorrect ? <Check className="size-3" /> : <X className="size-3" />}
                        {response.isCorrect ? "Correct" : "Incorrect"}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {categoryNames.get(response.categoryId) ?? response.categoryId}
                      </span>
                    </div>
                    <p className="text-sm font-medium">{response.prompt}</p>
                    <div className="mt-2 grid gap-1 text-xs sm:grid-cols-2">
                      {response.options.map((option, index) => (
                        <div
                          key={index}
                          className={cn(
                            "rounded border px-2 py-1",
                            index === response.correctOption
                              ? "border-success/40 bg-success-soft text-success"
                              : index === response.selectedOption
                                ? "border-destructive/40 bg-destructive-soft text-destructive"
                                : "border-border text-muted-foreground",
                          )}
                        >
                          {String.fromCharCode(65 + index)}. {option}
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              ) : (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  No responses available for this attempt.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
