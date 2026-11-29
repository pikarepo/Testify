"use client";

import {
  useMe,
  useMidterms,
  useMyAssignments,
  useMyAttempts,
  useMyReport,
  useSubjects,
} from "app-frontend";
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  ChartNoAxesCombined,
  GraduationCap,
  Play,
  ShieldCheck,
  Target,
  Trophy,
} from "lucide-react";
import Link from "next/link";
import { AccessGate } from "@/components/access-gate";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate, formatDuration, formatPercent } from "@/lib/format";
import { useSignedIn } from "@/lib/use-auth-view";
import { cn } from "@/lib/utils";

export function StudentDashboard() {
  const signedIn = useSignedIn();
  const { data: profile } = useMe();
  const classId = profile?.classId ?? undefined;
  const { data: subjects = [], isLoading: loadingSubjects } = useSubjects(classId);
  const { data: midterms = [] } = useMidterms(classId ? { classId } : {}, Boolean(classId));
  const { data: assignments = [], isLoading: loadingAssignments } = useMyAssignments(Boolean(classId));
  const { data: report, isLoading: loadingReport } = useMyReport();
  const { data: attempts = [] } = useMyAttempts();

  if (!signedIn) {
    return (
      <AccessGate
        icon={GraduationCap}
        action="signin"
        title="Sign in to your dashboard"
        description="Your enrolled class, subjects, assignments, and progress are available after sign-in."
      />
    );
  }

  if (profile?.role === "student" && !profile.classId) {
    return (
      <AccessGate
        icon={GraduationCap}
        action="class"
        title="Choose your class"
        description="Pick your semester and class to unlock your subject dashboard, assignments, and progress."
      />
    );
  }

  const firstName = profile?.fullName?.split(/\s+/)[0] ?? "there";
  const totals = report?.totals;
  const recentAttempts = (report?.recentAttempts ?? attempts).slice(0, 5);
  const activeAssignments = assignments.filter((a) => a.isActive).slice(0, 5);
  const subjectCards = subjects.slice(0, 8);
  const categoryStats = report?.byCategory ?? [];
  const weak = report?.weakestConcepts?.[0];

  return (
    <div className="space-y-6 sm:space-y-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <p className="text-sm text-muted-foreground">Welcome back, {firstName}</p>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Student dashboard</h1>
          <p className="max-w-2xl text-sm text-muted-foreground sm:text-base">
            Your class subjects, assignments, and progress in one place.
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Link href="/practice" className={cn(buttonVariants(), "w-full sm:w-auto")}>
            <Play /> Practice
          </Link>
          <Link href="/test" className={cn(buttonVariants({ variant: "outline" }), "w-full sm:w-auto")}>
            <ShieldCheck /> Graded test
          </Link>
        </div>
      </header>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Subjects", value: loadingSubjects ? null : String(subjects.length), hint: "In your class", icon: BookOpen, tone: "bg-primary-soft text-primary" },
          { label: "Assignments", value: loadingAssignments ? null : String(activeAssignments.length), hint: "Active now", icon: CalendarClock, tone: "bg-accent text-accent-foreground" },
          { label: "Average score", value: loadingReport ? null : formatPercent(totals?.averageScore), hint: `${formatPercent(totals?.accuracy)} accuracy`, icon: Trophy, tone: "bg-success-soft text-success" },
          { label: "Attempts", value: loadingReport ? null : String(totals?.attempts ?? 0), hint: `${formatDuration(totals?.totalTimeSeconds)} studied`, icon: ChartNoAxesCombined, tone: "bg-secondary text-secondary-foreground" },
        ].map((item) => (
          <Card key={item.label}>
            <CardContent className="pt-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm text-muted-foreground">{item.label}</p>
                  {item.value === null ? <Skeleton className="mt-1 h-8 w-16" /> : <p className="mt-1 text-2xl font-semibold tracking-tight">{item.value}</p>}
                  <p className="mt-1 text-xs text-muted-foreground">{item.hint}</p>
                </div>
                <span className={cn("grid size-10 shrink-0 place-items-center rounded-lg", item.tone)}>
                  <item.icon className="size-5" />
                </span>
              </div>
            </CardContent>
          </Card>
        ))}
      </section>

      <section className="grid gap-5 xl:grid-cols-[1.45fr_1fr]">
        <Card>
          <CardHeader className="flex-row items-start justify-between gap-3">
            <div>
              <CardTitle className="text-lg">Your subjects</CardTitle>
              <CardDescription>Subjects available in your enrolled class.</CardDescription>
            </div>
            <Link href="/topics" className="shrink-0 text-sm font-medium text-primary hover:underline">
              Browse topics
            </Link>
          </CardHeader>
          <CardContent>
            {loadingSubjects ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24 w-full rounded-xl" />)}
              </div>
            ) : subjectCards.length ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {subjectCards.map((subject) => (
                  <div key={subject.id} className="rounded-xl border border-border bg-surface/50 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{subject.name}</p>
                        <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                          {subject.description || "Practice questions and graded tests for this subject."}
                        </p>
                      </div>
                      <Badge variant="muted" className="shrink-0">Subject</Badge>
                    </div>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Link href={`/practice?subjectId=${subject.id}`} className={cn(buttonVariants({ size: "sm", variant: "outline" }), "h-8")}>
                        Practice
                      </Link>
                      <Link href={`/test?subjectId=${subject.id}`} className={cn(buttonVariants({ size: "sm", variant: "ghost" }), "h-8")}>
                        Test <ArrowRight />
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="py-8 text-center text-sm text-muted-foreground">No subjects are assigned to your class yet.</p>
            )}
          </CardContent>
        </Card>

        <div className="space-y-5">
          <Card className="border-primary/20 bg-gradient-to-br from-primary-soft/60 to-accent/30">
            <CardHeader>
              <Badge variant="primary" className="w-fit">Focus next</Badge>
              <CardTitle className="text-lg">
                {weak ? weak.concept : "Start your first practice set"}
              </CardTitle>
              <CardDescription>
                {weak
                  ? `${weak.categoryName} · ${formatPercent(weak.percentage)} accuracy. A short focused set will help most.`
                  : "Pick any subject and start practicing. Your dashboard will adapt as you learn."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Link
                href={weak ? `/practice?topic=${weak.categoryId}` : "/practice"}
                className={cn(buttonVariants(), "w-full")}
              >
                <Target /> {weak ? "Practice this concept" : "Start practicing"}
              </Link>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Midterms</CardTitle>
              <CardDescription>Exam periods in your semester.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {midterms.length ? midterms.slice(0, 4).map((m) => (
                <div key={m.id} className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{m.name}</p>
                    <p className="text-xs text-muted-foreground">{m.subjectIds.length} subject{m.subjectIds.length === 1 ? "" : "s"}</p>
                  </div>
                  <Badge variant={m.isActive ? "success" : "muted"}>{m.isActive ? "Active" : "Planned"}</Badge>
                </div>
              )) : (
                <p className="py-4 text-center text-sm text-muted-foreground">No midterms configured.</p>
              )}
            </CardContent>
          </Card>
        </div>
      </section>

      <section className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-start justify-between gap-3">
            <div>
              <CardTitle className="text-lg">Active assignments</CardTitle>
              <CardDescription>Quizzes assigned by your instructor.</CardDescription>
            </div>
            <Link href="/test" className="shrink-0 text-sm font-medium text-primary hover:underline">All tests</Link>
          </CardHeader>
          <CardContent className="space-y-2">
            {loadingAssignments ? (
              [0, 1, 2].map((i) => <Skeleton key={i} className="h-16 w-full" />)
            ) : activeAssignments.length ? (
              activeAssignments.map((a) => (
                <div key={a.id} className="flex flex-col gap-3 rounded-lg border border-border p-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{a.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {a.subjectName ?? "Subject"} · {a.questionCount} questions{a.dueAt ? ` · Due ${formatDate(a.dueAt)}` : ""}
                    </p>
                  </div>
                  <Link href="/test" className={cn(buttonVariants({ size: "sm" }), "w-full sm:w-auto")}>Open</Link>
                </div>
              ))
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">No active assignments right now.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-start justify-between gap-3">
            <div>
              <CardTitle className="text-lg">Recent attempts</CardTitle>
              <CardDescription>Your latest graded performance.</CardDescription>
            </div>
            <Link href="/results" className="shrink-0 text-sm font-medium text-primary hover:underline">Full report</Link>
          </CardHeader>
          <CardContent className="space-y-2">
            {recentAttempts.length ? recentAttempts.map((attempt) => (
              <div key={attempt.id} className="flex items-center justify-between gap-3 rounded-lg px-1 py-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{attempt.questionCount} questions</p>
                  <p className="text-xs text-muted-foreground">{formatDate(attempt.submittedAt ?? attempt.startedAt)} · {formatDuration(attempt.durationSeconds)}</p>
                </div>
                <Badge variant={attempt.voidedAt ? "muted" : attempt.percentage >= 50 ? "success" : "destructive"}>
                  {attempt.voidedAt ? "Voided" : formatPercent(attempt.percentage)}
                </Badge>
              </div>
            )) : (
              <p className="py-6 text-center text-sm text-muted-foreground">No attempts yet. Take a graded test to get started.</p>
            )}
          </CardContent>
        </Card>
      </section>

      {categoryStats.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Topic performance</CardTitle>
            <CardDescription>Accuracy by topic area across your graded attempts.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            {categoryStats.slice(0, 8).map((stat) => (
              <div key={stat.key} className="space-y-1.5">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate font-medium">{stat.label}</span>
                  <span className="shrink-0 text-muted-foreground">{formatPercent(stat.percentage)}</span>
                </div>
                <Progress value={stat.percentage} indicatorClassName={stat.percentage < 50 ? "bg-warning" : "bg-primary"} />
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
