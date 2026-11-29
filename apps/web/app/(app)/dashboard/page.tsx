"use client";

import { useMe, useMyAttempts, useMyReport } from "app-frontend";
import { ArrowUpRight, Clock3, Play, Sparkles, Target, Trophy } from "lucide-react";
import Link from "next/link";
import { GoogleSignInButton } from "@/components/google-sign-in-button";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate, formatDuration, formatPercent, initials } from "@/lib/format";
import { useSignedIn } from "@/lib/use-auth-view";
import { cn } from "@/lib/utils";

export default function DashboardPage() {
  const signedIn = useSignedIn();
  const { data: profile } = useMe();
  const { data: report, isLoading } = useMyReport();
  const { data: attempts } = useMyAttempts();

  const totals = report?.totals;
  const summary = [
    {
      label: "Questions answered",
      value: totals ? String(totals.questions) : "—",
      hint: `${totals?.correct ?? 0} correct`,
      icon: Target,
      tone: "bg-primary-soft text-primary",
    },
    {
      label: "Attempts taken",
      value: totals ? String(totals.attempts) : "—",
      hint: `${totals?.bestScore ?? 0}% best`,
      icon: Sparkles,
      tone: "bg-accent text-accent-foreground",
    },
    {
      label: "Average score",
      value: formatPercent(totals?.averageScore),
      hint: `${formatPercent(totals?.accuracy)} accuracy`,
      icon: Trophy,
      tone: "bg-success-soft text-success",
    },
    {
      label: "Time studied",
      value: formatDuration(totals?.totalTimeSeconds),
      hint: "All attempts",
      icon: Clock3,
      tone: "bg-secondary text-secondary-foreground",
    },
  ];

  const firstName = profile?.fullName?.split(" ")[0] ?? "there";
  const weakConcept = report?.weakestConcepts?.[0];
  const recent = report?.recentAttempts?.slice(0, 5) ?? attempts?.slice(0, 5) ?? [];

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <p className="text-sm text-muted-foreground">
            {signedIn ? `Welcome back, ${firstName}` : "Welcome to go-quiz"}
          </p>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Your dashboard</h1>
          <p className="text-muted-foreground">
            {signedIn
              ? "A quick look at where you stand and what to tackle next."
              : "Sign in to track your progress across every attempt."}
          </p>
        </div>
        <Link href="/practice" className={cn(buttonVariants(), "w-full sm:w-auto")}>
          <Play /> Continue practising
        </Link>
      </header>

      {!signedIn && (
        <Card className="border-primary/20 bg-gradient-to-br from-primary-soft to-accent/40">
          <CardContent className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-semibold">Track every attempt</h2>
              <p className="text-sm text-muted-foreground">
                Graded tests save your results and build a personal concept report.
              </p>
            </div>
            <GoogleSignInButton variant="outline" className="shrink-0">
              Sign in with Google
            </GoogleSignInButton>
          </CardContent>
        </Card>
      )}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {summary.map((item) => (
          <Card key={item.label}>
            <CardContent className="space-y-3 pt-5">
              <div className="flex items-center justify-between">
                <span className={cn("grid size-10 place-items-center rounded-lg", item.tone)}>
                  <item.icon className="size-5" />
                </span>
                <Badge variant="muted">{item.hint}</Badge>
              </div>
              <div>
                {isLoading ? (
                  <Skeleton className="h-8 w-20" />
                ) : (
                  <p className="text-2xl font-semibold tracking-tight">{item.value}</p>
                )}
                <p className="text-sm text-muted-foreground">{item.label}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </section>

      <section className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Topic performance</CardTitle>
            <CardDescription>
              Accuracy by topic area from your graded attempts
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {isLoading ? (
              [0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-10 w-full" />)
            ) : report?.byCategory?.length ? (
              report.byCategory.slice(0, 6).map((stat) => (
                <div key={stat.key} className="space-y-2">
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="truncate font-medium">{stat.label}</span>
                    <span className="shrink-0 text-muted-foreground">
                      {formatPercent(stat.percentage)}
                    </span>
                  </div>
                  <Progress
                    value={stat.percentage}
                    indicatorClassName={stat.percentage < 50 ? "bg-warning" : "bg-primary"}
                  />
                </div>
              ))
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">
                Complete a graded test to see your topic breakdown.
              </p>
            )}
            <Link
              href="/results"
              className="inline-flex items-center gap-1 pt-1 text-sm font-medium text-primary hover:underline"
            >
              Full report <ArrowUpRight className="size-4" />
            </Link>
          </CardContent>
        </Card>

        <Card className="overflow-hidden border-primary/20 bg-gradient-to-br from-primary-soft to-accent/40">
          <CardHeader>
            <Badge variant="primary" className="w-fit">Recommended next</Badge>
            <CardTitle className="pt-2 text-xl">
              {weakConcept ? weakConcept.concept : "Start with a practice set"}
            </CardTitle>
            <CardDescription>
              {weakConcept
                ? `${weakConcept.categoryName} · ${formatPercent(weakConcept.percentage)} accuracy. Focus here to close the biggest gap.`
                : "Work through a mixed set and let the results show you where to focus."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link
              href={weakConcept ? `/practice?topic=${weakConcept.categoryId}` : "/practice"}
              className={cn(buttonVariants(), "w-full")}
            >
              <Target /> {weakConcept ? "Practise this concept" : "Start practising"}
            </Link>
          </CardContent>
        </Card>
      </section>

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <div>
            <CardTitle className="text-lg">Recent attempts</CardTitle>
            <CardDescription>Your latest graded tests</CardDescription>
          </div>
          <Link href="/results" className="text-sm font-medium text-primary hover:underline">
            View all
          </Link>
        </CardHeader>
        <CardContent className="space-y-1">
          {isLoading ? (
            [0, 1, 2].map((i) => <Skeleton key={i} className="h-14 w-full" />)
          ) : recent.length ? (
            recent.map((attempt) => (
              <div
                key={attempt.id}
                className="flex items-center justify-between gap-4 rounded-lg px-2 py-3 hover:bg-muted/60"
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
                <div className="flex items-center gap-3">
                  <Badge variant={attempt.voidedAt ? "muted" : attempt.percentage >= 50 ? "success" : "destructive"}>
                    {attempt.voidedAt ? "Voided" : formatPercent(attempt.percentage)}
                  </Badge>
                </div>
              </div>
            ))
          ) : (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No attempts yet. Take a graded test to get started.
            </p>
          )}
        </CardContent>
      </Card>

      {profile && (
        <p className="break-words text-center text-xs text-muted-foreground">
          Signed in as {profile.email} ·{" "}
          <span className="inline-flex items-center gap-1">
            <span className="grid size-5 place-items-center rounded-full bg-primary text-[10px] font-semibold text-primary-foreground">
              {initials(profile.fullName)}
            </span>
            {profile.role}
          </span>
        </p>
      )}
    </div>
  );
}
