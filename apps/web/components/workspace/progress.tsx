'use client';

import { BarChart3, ChartNoAxesCombined, Layers3, Target, TrendingUp } from 'lucide-react';
import { useMemo, useState } from 'react';
import { fieldControlClassName } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { formatPercent } from '@/lib/format';
import { useMyReport } from '@/lib/student/hooks';
import { cn } from '@/lib/utils';
import { useWorkspaceScope } from './scope';
import { AccessGate, Empty, Kpi, KpiRow, Panel, WorkspacePage } from './ui';

export function ProgressPage() {
  const { access, progress, loadingProgress, currentMidtermName, currentMidtermId, needsClass } =
    useWorkspaceScope();
  const [midtermId, setMidtermId] = useState('');

  const midterms = useMemo(() => progress?.midterms ?? [], [progress]);
  const selectedId = midtermId || currentMidtermId;
  const selected = useMemo(
    () => midterms.find((midterm) => midterm.midtermId === selectedId),
    [midterms, selectedId],
  );
  // Topic accuracy and weakest concepts follow the selected period too; without
  // this they kept showing every previous midterm's data.
  const { data: report, isLoading: loadingReport } = useMyReport(selectedId || undefined);
  const subjects = selected?.subjects ?? progress?.subjects ?? [];

  if (access.loading) {
    return (
      <WorkspacePage
        icon={ChartNoAxesCombined}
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
        description="Verify your class enrollment code to see progress for your class."
        action="class"
      />
    );
  }

  const totals = progress?.totals;
  const selectedAccuracy = selected?.accuracy ?? totals?.accuracy ?? 0;
  const selectedAttempts = selected?.attempts ?? totals?.attempts ?? 0;
  const selectedQuestions = selected
    ? selected.subjects.reduce((sum, subject) => sum + subject.questions, 0)
    : (totals?.questions ?? 0);

  return (
    <WorkspacePage
      icon={ChartNoAxesCombined}
      title="My progress"
      description="Accuracy by exam period, subject and concept — based on graded attempts only."
      meta={
        <span className="rounded-full bg-primary-soft px-2.5 py-0.5 font-medium text-primary">
          {currentMidtermName}
        </span>
      }
      actions={
        midterms.length > 1 ? (
          <label className="flex items-center gap-1.5 text-fluid-2xs text-muted-foreground">
            <Layers3 className="size-3.5 shrink-0" aria-hidden />
            <span className="sr-only">Exam period</span>
            <select
              value={selectedId}
              onChange={(event) => setMidtermId(event.target.value)}
              className={cn(
                fieldControlClassName,
                'h-9 min-h-9 w-auto max-w-44 ps-2 pe-7 py-1 text-fluid-2xs',
              )}
            >
              {midterms.map((midterm) => (
                <option key={midterm.midtermId} value={midterm.midtermId}>
                  {midterm.midtermName}
                  {midterm.current ? ' (current)' : ''}
                </option>
              ))}
            </select>
          </label>
        ) : undefined
      }
    >
      <KpiRow>
        <Kpi label="Attempts" value={selectedAttempts} icon={BarChart3} loading={loadingProgress} />
        <Kpi
          label="Questions"
          value={selectedQuestions}
          icon={Target}
          tone="muted"
          loading={loadingProgress}
        />
        <Kpi
          label="Accuracy"
          value={formatPercent(selectedAccuracy)}
          icon={TrendingUp}
          tone="success"
          loading={loadingProgress}
        />
        <Kpi
          label="Exam periods"
          value={midterms.length}
          icon={Layers3}
          tone="primary"
          loading={loadingProgress}
        />
      </KpiRow>

      <div className="grid min-w-0 items-start gap-3.5 lg:grid-cols-3">
        <Panel
          className="lg:col-span-2"
          title={selected?.midtermName ?? currentMidtermName}
          description="Every subject in this period, including those without attempts."
          count={subjects.length}
          flush
        >
          {loadingProgress ? (
            <div className="card-body space-y-2">
              {[0, 1, 2].map((key) => (
                <div key={key} className="h-12 animate-pulse rounded-lg bg-muted" />
              ))}
            </div>
          ) : subjects.length === 0 ? (
            <div className="card-body">
              <Empty icon={Layers3} title="No subject progress in this period yet." />
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {subjects.map((subject) => (
                <li key={subject.subjectId} className="min-w-0 px-4 py-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <p
                      className="min-w-0 truncate text-fluid-2xs font-medium"
                      title={subject.subjectName}
                    >
                      {subject.subjectName}
                    </p>
                    <span className="shrink-0 text-fluid-2xs font-medium tabular-nums">
                      {formatPercent(subject.accuracy)}
                    </span>
                  </div>
                  <div className="mt-1.5">
                    <Progress
                      value={Math.min(100, subject.accuracy)}
                      className="h-1.5"
                      indicatorClassName={subject.accuracy < 50 ? 'bg-warning' : 'bg-primary'}
                      label={`${subject.subjectName} accuracy`}
                    />
                  </div>
                  <p className="mt-1 truncate t-meta text-muted-foreground">
                    {subject.attempts} attempt{subject.attempts === 1 ? '' : 's'} ·{' '}
                    {subject.questions} questions ·{' '}
                    {subject.weakestConcept
                      ? `weakest: ${subject.weakestConcept}`
                      : 'no weak concept'}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <div className="app-stack">
          <Panel
            title="Period history"
            description="Accuracy per exam period."
            count={midterms.length}
            flush
          >
            {midterms.length === 0 ? (
              <div className="card-body">
                <Empty icon={Layers3} title="No exam periods yet." />
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {midterms.map((midterm) => (
                  <li
                    key={midterm.midtermId}
                    className={cn(
                      'min-w-0 px-4 py-2.5',
                      midterm.midtermId === selectedId && 'bg-primary-soft/40',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="min-w-0 truncate text-fluid-2xs font-medium">
                        {midterm.midtermName}
                      </p>
                      <span className="shrink-0 text-fluid-2xs tabular-nums text-muted-foreground">
                        {formatPercent(midterm.accuracy)}
                      </span>
                    </div>
                    <p className="truncate t-meta text-muted-foreground">
                      {midterm.attempts} attempt{midterm.attempts === 1 ? '' : 's'}
                      {midterm.current ? ' · current' : ''}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Weakest concepts" description="Where extra practice pays off most." flush>
            {(report?.weakestConcepts ?? []).length === 0 ? (
              <div className="card-body">
                <Empty
                  icon={Target}
                  title="Not enough data yet."
                  description="Finish a local test to see concepts ranked by accuracy."
                />
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {(report?.weakestConcepts ?? []).slice(0, 6).map((concept) => (
                  <li key={concept.key} className="min-w-0 px-4 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="min-w-0 truncate text-fluid-2xs" title={concept.concept}>
                        {concept.concept}
                      </p>
                      <span className="shrink-0 text-fluid-2xs font-medium tabular-nums text-warning">
                        {formatPercent(concept.percentage)}
                      </span>
                    </div>
                    <p className="truncate t-meta text-muted-foreground">{concept.categoryName}</p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      <Panel title="Topic accuracy" description="Every topic that has graded responses." flush>
        {loadingReport ? (
          <div className="card-body space-y-2">
            {[0, 1, 2].map((key) => (
              <div key={key} className="h-10 animate-pulse rounded-lg bg-muted" />
            ))}
          </div>
        ) : (report?.byCategory ?? []).length === 0 ? (
          <div className="card-body">
            <Empty icon={BarChart3} title="No topic data yet." />
          </div>
        ) : (
          <div className="gap-4 p-4 sm:columns-2 lg:columns-3">
            {(report?.byCategory ?? []).map((stat) => (
              <div key={stat.key} className="mb-3 min-w-0 break-inside-avoid">
                <div className="flex items-center justify-between gap-2">
                  <p className="min-w-0 truncate text-fluid-2xs" title={stat.label}>
                    {stat.label}
                  </p>
                  <span className="shrink-0 text-fluid-2xs font-medium tabular-nums">
                    {formatPercent(stat.percentage)}
                  </span>
                </div>
                <Progress
                  value={stat.percentage}
                  className="mt-1.5 h-1.5"
                  indicatorClassName={stat.percentage < 50 ? 'bg-warning' : 'bg-primary'}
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
