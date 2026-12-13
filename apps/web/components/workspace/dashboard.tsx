'use client';

import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CalendarClock,
  ChartNoAxesCombined,
  LayoutDashboard,
  Play,
  ShieldCheck,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { buttonVariants } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { formatDate, formatDuration, formatPercent } from '@/lib/format';
import { useMyAttempts, useMyReport, useStudentAssignments } from '@/lib/student/hooks';
import { cn } from '@/lib/utils';
import { scopeHref, useWorkspaceScope } from './scope';
import { AccessGate, Empty, Kpi, KpiRow, Panel, WorkspacePage } from './ui';

function ToneBar({ value }: { value: number }) {
  return (
    <Progress
      value={Math.min(100, Math.max(0, value))}
      className="h-1.5"
      indicatorClassName={value < 50 ? 'bg-warning' : 'bg-primary'}
      label={`Accuracy ${Math.round(value)}%`}
    />
  );
}

export function DashboardPage() {
  const {
    access,
    profile,
    subjects,
    loadingSubjects,
    progress,
    loadingProgress,
    currentMidtermId,
    currentMidtermName,
    needsClass,
  } = useWorkspaceScope();
  const { data: report, isLoading: loadingReport } = useMyReport(currentMidtermId || undefined);
  const { data: assignments = [], isLoading: loadingAssignments } = useStudentAssignments(
    currentMidtermId || undefined,
  );
  const { data: attempts = [], isLoading: loadingAttempts } = useMyAttempts(
    currentMidtermId || undefined,
  );
  // Declared before any early return: hooks must keep the same order.
  const [expanded, setExpanded] = useState(false);

  if (access.loading) {
    return (
      <WorkspacePage
        icon={LayoutDashboard}
        title="Loading workspace"
        description="Checking your class access…"
      >
        <div className="space-y-3">
          <div className="h-24 animate-pulse rounded-2xl bg-muted" />
          <div className="h-40 animate-pulse rounded-2xl bg-muted" />
        </div>
      </WorkspacePage>
    );
  }

  if (needsClass) {
    return (
      <AccessGate
        title="Class access required"
        description="Verify your class enrollment code to open your dashboard, subjects and quizzes."
        action="class"
      />
    );
  }

  const firstName = profile?.fullName?.split(/\s+/)[0] ?? 'there';
  const totals = report?.totals;
  const activeAssignments = assignments.filter((assignment) => assignment.isActive);
  const recentAttempts = report?.recentAttempts ?? attempts;
  const midterm = progress?.midterms.find((entry) => entry.midtermId === currentMidtermId);
  const rows = midterm?.subjects ?? progress?.subjects ?? [];
  const knownIds = new Set(rows.map((row) => row.subjectId));
  const extraSubjects = subjects
    .filter((subject) => !knownIds.has(subject.id))
    .map((subject) => ({
      subjectId: subject.id,
      subjectName: subject.name,
      attempts: 0,
      accuracy: 0,
      lastAttemptAt: null,
      weakestConcept: null,
    }));
  const subjectRows = [...rows, ...extraSubjects];
  const allSubjectIds = subjectRows.map((row) => row.subjectId);
  const weakest = report?.weakestConcepts?.[0];
  const visibleSubjects = expanded ? subjectRows : subjectRows.slice(0, 5);

  return (
    <WorkspacePage
      icon={ChartNoAxesCombined}
      title="Dashboard"
      description={`Welcome back, ${firstName}. Here is where your class stands right now.`}
      meta={
        <>
          <span className="rounded-full bg-primary-soft px-2.5 py-0.5 font-medium text-primary">
            {currentMidtermName}
          </span>
          <span>Admin-configured exam period</span>
        </>
      }
      actions={
        <>
          <Link href="/practice" className={cn(buttonVariants({ size: 'sm' }), 'min-h-9')}>
            <Play aria-hidden /> Practice
          </Link>
          <Link
            href="/test"
            className={cn(buttonVariants({ size: 'sm', variant: 'outline' }), 'min-h-9')}
          >
            <ShieldCheck aria-hidden /> Graded test
          </Link>
        </>
      }
    >
      <KpiRow>
        <Kpi label="Subjects" value={subjects.length} icon={BookOpen} loading={loadingSubjects} />
        <Kpi
          label="Assignments"
          value={activeAssignments.length}
          icon={CalendarClock}
          tone="warning"
          loading={loadingAssignments}
        />
        <Kpi
          label="Average score"
          value={formatPercent(totals?.averageScore ?? 0)}
          icon={Trophy}
          tone="success"
          loading={loadingReport}
        />
        <Kpi
          label="Attempts"
          value={totals?.attempts ?? 0}
          icon={BarChart3}
          tone="muted"
          loading={loadingReport || loadingAttempts}
        />
      </KpiRow>

      <div className="grid min-w-0 items-start gap-3.5 lg:grid-cols-3">
        <Panel
          className="lg:col-span-2"
          title="Subjects in this midterm"
          description="Accuracy, workload and the weakest concept for every subject."
          count={subjectRows.length}
          actions={
            <Link
              href={scopeHref('/topics', {
                subjectIds: allSubjectIds,
                midtermId: currentMidtermId,
              })}
              className="inline-flex items-center gap-1 text-fluid-2xs font-medium text-primary hover:underline"
            >
              Browse topics <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          }
          flush
        >
          {loadingProgress || loadingSubjects ? (
            <div className="card-body space-y-2">
              {[0, 1, 2, 3].map((key) => (
                <div key={key} className="h-14 animate-pulse rounded-lg bg-muted" />
              ))}
            </div>
          ) : subjectRows.length === 0 ? (
            <div className="card-body">
              <Empty
                icon={BookOpen}
                title="No subjects are assigned to this midterm yet."
                description="Your administrator adds subjects once they are published."
              />
            </div>
          ) : (
            <>
              <ul className="divide-y divide-border">
                {visibleSubjects.map((row) => {
                  const accuracy = row.accuracy ?? 0;
                  const weakestConcept =
                    typeof row.weakestConcept === 'string' ? row.weakestConcept : null;
                  return (
                    <li
                      key={row.subjectId}
                      className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-3 transition-colors hover:bg-muted/40 sm:px-5"
                    >
                      <div className="min-w-0">
                        <p className="truncate t-body font-medium" title={row.subjectName}>
                          {row.subjectName}
                        </p>
                        <p className="mt-0.5 truncate t-meta text-muted-foreground">
                          {row.attempts ?? 0} attempt{row.attempts === 1 ? '' : 's'} ·{' '}
                          {weakestConcept ? `Weakest: ${weakestConcept}` : 'No weak concept yet'}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="text-fluid-2xs tabular-nums text-muted-foreground">
                          {formatPercent(accuracy)}
                        </span>
                        <div className="hidden w-24 sm:block">
                          <ToneBar value={accuracy} />
                        </div>
                        <Link
                          href={scopeHref('/practice', {
                            subjectIds: [row.subjectId],
                            midtermId: currentMidtermId,
                          })}
                          className="rounded-lg border border-border px-2.5 py-1.5 text-fluid-2xs font-medium text-primary transition-colors hover:border-primary/40 hover:bg-primary-soft"
                        >
                          Practice
                        </Link>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {subjectRows.length > 5 && (
                <div className="border-t border-border p-3">
                  <button
                    type="button"
                    onClick={() => setExpanded((value) => !value)}
                    className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-fluid-2xs font-medium text-primary transition-colors hover:bg-primary-soft"
                  >
                    {expanded ? 'Show less' : `Show ${subjectRows.length - 5} more`}
                  </button>
                </div>
              )}
            </>
          )}
        </Panel>

        <div className="app-stack">
          <Panel
            title="Focus next"
            description="A short set based on your recent results."
            actions={<Sparkles className="size-4 text-primary" aria-hidden />}
          >
            <p className="t-body font-medium">
              {weakest?.concept ?? 'Start your first practice set'}
            </p>
            <p className="mt-1 text-pretty t-meta text-muted-foreground">
              {weakest
                ? `${weakest.categoryName} · ${formatPercent(weakest.percentage)} accuracy.`
                : 'Pick any subject and your dashboard will adapt as you learn.'}
            </p>
            <Link
              href={scopeHref('/practice', {
                subjectIds: allSubjectIds,
                midtermId: currentMidtermId,
              })}
              className={cn(buttonVariants({ size: 'sm' }), 'mt-3 inline-flex min-h-9 w-full')}
            >
              <Target aria-hidden /> {weakest ? 'Practice this concept' : 'Start practising'}
            </Link>
          </Panel>

          <Panel
            title="Active assignments"
            description="Quizzes assigned by your instructor."
            count={activeAssignments.length}
            flush
          >
            {loadingAssignments ? (
              <div className="card-body space-y-2">
                <div className="h-10 animate-pulse rounded-lg bg-muted" />
                <div className="h-10 animate-pulse rounded-lg bg-muted" />
              </div>
            ) : activeAssignments.length === 0 ? (
              <div className="card-body">
                <Empty
                  icon={CalendarClock}
                  title="No active assignments."
                  description="When your instructor assigns a quiz it appears here."
                />
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {activeAssignments.slice(0, 4).map((assignment) => (
                  <li key={assignment.id} className="min-w-0 px-4 py-2.5">
                    <p className="truncate text-fluid-2xs font-medium" title={assignment.title}>
                      {assignment.title}
                    </p>
                    <p className="truncate t-meta text-muted-foreground">
                      {assignment.questionCount} questions
                      {assignment.dueAt ? ` · due ${formatDate(assignment.dueAt)}` : ''}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      <div className="grid min-w-0 items-start gap-3.5 md:grid-cols-2">
        <Panel title="Recent attempts" description="Your latest graded performance." flush>
          {loadingReport || loadingAttempts ? (
            <div className="card-body space-y-2">
              <div className="h-10 animate-pulse rounded-lg bg-muted" />
              <div className="h-10 animate-pulse rounded-lg bg-muted" />
            </div>
          ) : recentAttempts.length === 0 ? (
            <div className="card-body">
              <Empty
                icon={ChartNoAxesCombined}
                title="No attempts yet."
                description="Take a graded test to see scores and study time here."
              />
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {recentAttempts.slice(0, 5).map((attempt) => {
                let attemptClass = 'bg-destructive-soft text-destructive';
                let attemptLabel = formatPercent(attempt.percentage);
                if (attempt.voidedAt) {
                  attemptClass = 'bg-muted text-muted-foreground';
                  attemptLabel = 'Voided';
                } else if (attempt.percentage >= 50) {
                  attemptClass = 'bg-success-soft text-success';
                }
                return (
                  <li
                    key={attempt.id}
                    className="flex min-w-0 items-center justify-between gap-3 px-4 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-fluid-2xs font-medium">
                        {attempt.questionCount} questions
                      </p>
                      <p className="truncate t-meta text-muted-foreground">
                        {formatDate(attempt.submittedAt ?? attempt.startedAt)} ·{' '}
                        {formatDuration(attempt.durationSeconds)}
                      </p>
                    </div>
                    <span
                      className={cn(
                        'shrink-0 rounded-full px-2 py-0.5 text-fluid-2xs font-medium tabular-nums',
                        attemptClass,
                      )}
                    >
                      {attemptLabel}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel title="Topic performance" description="Accuracy across your graded attempts." flush>
          {(report?.byCategory ?? []).length === 0 ? (
            <div className="card-body">
              <Empty
                icon={Target}
                title="No topic data yet."
                description="Complete a graded test to see accuracy by topic."
              />
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {(report?.byCategory ?? []).slice(0, 5).map((stat) => (
                <li key={stat.key} className="min-w-0 px-4 py-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <p className="min-w-0 truncate text-fluid-2xs" title={stat.label}>
                      {stat.label}
                    </p>
                    <span className="shrink-0 text-fluid-2xs font-medium tabular-nums">
                      {formatPercent(stat.percentage)}
                    </span>
                  </div>
                  <div className="mt-1.5">
                    <ToneBar value={stat.percentage} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </WorkspacePage>
  );
}
