"use client";

import { useMyReport, useMyAttempts, useMe } from "app-frontend";
import { BarChart3, BookOpen, Flame, GraduationCap, Target, TrendingUp } from "lucide-react";
import Link from "next/link";
import { AccessGate } from "@/components/access-gate";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDuration, formatPercent } from "@/lib/format";
import { useSignedIn } from "@/lib/use-auth-view";
import { cn } from "@/lib/utils";

const gapTone: Record<string, "destructive" | "warning" | "primary" | "success"> = {
  critical: "destructive", weak: "warning", developing: "warning", solid: "primary", strong: "success",
};

export function ProgressView() {
  const signedIn = useSignedIn();
  const { data: profile } = useMe();
  const { data: report, isLoading } = useMyReport();
  const { data: attempts = [] } = useMyAttempts();

  if (!signedIn) return <AccessGate icon={BarChart3} action="signin" title="Sign in to track progress" description="Your academic progress, concept gaps, and trends are saved to your account." />;
  if (profile?.role === "student" && !profile.classId) return <AccessGate icon={GraduationCap} action="class" title="Choose your class" description="Progress is tracked against your class question bank. Select your class to continue." />;

  const totals = report?.totals;
  const recent = (report?.recentAttempts ?? attempts).slice(0, 8);

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">My Progress</h1>
          <p className="text-sm text-muted-foreground sm:text-base">A complete view of your academic performance and where to focus next.</p>
        </div>
        <Link href="/results" className={cn(buttonVariants({ variant: "outline" }), "w-full sm:w-auto")}>Attempt history</Link>
      </header>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Accuracy", value: formatPercent(totals?.accuracy), icon: Target, hint: `${totals?.correct ?? 0}/${totals?.questions ?? 0} correct` },
          { label: "Average score", value: formatPercent(totals?.averageScore), icon: TrendingUp, hint: `Best ${formatPercent(totals?.bestScore)}` },
          { label: "Attempts", value: String(totals?.attempts ?? 0), icon: BarChart3, hint: `${totals?.questions ?? 0} questions` },
          { label: "Study time", value: formatDuration(totals?.totalTimeSeconds), icon: Flame, hint: "Across graded tests" },
        ].map((item) => (
          <Card key={item.label}>
            <CardContent className="pt-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm text-muted-foreground">{item.label}</p>
                  {isLoading ? <Skeleton className="mt-1 h-8 w-20" /> : <p className="mt-1 text-2xl font-semibold tracking-tight">{item.value}</p>}
                  <p className="mt-1 text-xs text-muted-foreground">{item.hint}</p>
                </div>
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary"><item.icon className="size-5" /></span>
              </div>
            </CardContent>
          </Card>
        ))}
      </section>

      <section className="grid gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Weakest concepts</CardTitle>
            <CardDescription>Prioritize these for your next practice session.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {isLoading ? [0,1,2,3,4].map((i) => <Skeleton key={i} className="h-14 w-full" />) : report?.weakestConcepts?.length ? report.weakestConcepts.slice(0, 8).map((c) => (
              <div key={`${c.categoryId}-${c.concept}`} className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{c.concept}</p>
                  <p className="truncate text-xs text-muted-foreground">{c.categoryName} · {c.correct}/{c.total} correct</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="text-sm font-medium">{formatPercent(c.percentage)}</span>
                  <Badge variant={gapTone[c.gapLevel] ?? "muted"}>{c.gapLevel}</Badge>
                </div>
              </div>
            )) : <p className="py-8 text-center text-sm text-muted-foreground">No concept data yet. Complete a graded test to build your progress report.</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Strongest concepts</CardTitle>
            <CardDescription>Areas where you&apos;re performing well.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {isLoading ? [0,1,2,3,4].map((i) => <Skeleton key={i} className="h-14 w-full" />) : report?.strongestConcepts?.length ? report.strongestConcepts.slice(0, 8).map((c) => (
              <div key={`${c.categoryId}-${c.concept}`} className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{c.concept}</p>
                  <p className="truncate text-xs text-muted-foreground">{c.categoryName}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="text-sm font-medium text-success">{formatPercent(c.percentage)}</span>
                  <Badge variant="success">{c.gapLevel}</Badge>
                </div>
              </div>
            )) : <p className="py-8 text-center text-sm text-muted-foreground">Strengths will appear after graded attempts.</p>}
          </CardContent>
        </Card>
      </section>

      <section className="grid gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-lg">Topic accuracy</CardTitle><CardDescription>Performance by topic/category.</CardDescription></CardHeader>
          <CardContent className="space-y-4">
            {report?.byCategory?.length ? report.byCategory.map((stat) => (
              <div key={stat.key} className="space-y-1.5">
                <div className="flex items-center justify-between gap-3 text-sm"><span className="min-w-0 truncate font-medium">{stat.label}</span><span className="shrink-0 text-muted-foreground">{stat.correct}/{stat.total} · {formatPercent(stat.percentage)}</span></div>
                <Progress value={stat.percentage} indicatorClassName={stat.percentage < 50 ? "bg-warning" : "bg-primary"} />
              </div>
            )) : <p className="py-6 text-center text-sm text-muted-foreground">No topic data yet.</p>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-lg">Difficulty breakdown</CardTitle><CardDescription>How you perform across difficulty levels.</CardDescription></CardHeader>
          <CardContent className="space-y-4">
            {report?.byDifficulty?.length ? report.byDifficulty.map((stat) => (
              <div key={stat.key} className="space-y-1.5">
                <div className="flex items-center justify-between gap-3 text-sm"><span className="capitalize font-medium">{stat.label}</span><span className="shrink-0 text-muted-foreground">{stat.correct}/{stat.total} · {formatPercent(stat.percentage)}</span></div>
                <Progress value={stat.percentage} />
              </div>
            )) : <p className="py-6 text-center text-sm text-muted-foreground">No difficulty data yet.</p>}
          </CardContent>
        </Card>
      </section>

      <Card>
        <CardHeader className="flex-row items-start justify-between gap-3">
          <div><CardTitle className="text-lg">Recent score trend</CardTitle><CardDescription>Your latest graded attempts.</CardDescription></div>
          <Link href="/practice" className={cn(buttonVariants({ size: "sm" }), "shrink-0")}><BookOpen /> Practice weak areas</Link>
        </CardHeader>
        <CardContent>
          {recent.length ? (
            <div className="space-y-2">
              {recent.map((a) => (
                <div key={a.id} className="flex items-center gap-3 rounded-lg border border-border px-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="font-medium">{a.questionCount} questions</span>
                      <span className={cn("font-semibold", a.voidedAt ? "text-muted-foreground" : a.percentage >= 50 ? "text-success" : "text-destructive")}>{a.voidedAt ? "Voided" : formatPercent(a.percentage)}</span>
                    </div>
                    <Progress value={a.voidedAt ? 0 : a.percentage} className="mt-2 h-1.5" indicatorClassName={a.voidedAt ? "bg-muted-foreground" : a.percentage >= 50 ? "bg-success" : "bg-destructive"} />
                  </div>
                </div>
              ))}
            </div>
          ) : <p className="py-8 text-center text-sm text-muted-foreground">Take a graded test to see your trend.</p>}
        </CardContent>
      </Card>
    </div>
  );
}
