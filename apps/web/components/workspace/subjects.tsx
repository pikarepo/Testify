'use client';

import { ArrowRight, BookOpen, GraduationCap, Layers3, Search } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';

import { buttonVariants } from '@/components/ui/button';
import { formatPercent } from '@/lib/format';
import { cn } from '@/lib/utils';
import { scopeHref, useWorkspaceScope } from './scope';
import { AccessGate, Empty, Kpi, KpiRow, Panel, WorkspacePage } from './ui';

export function SubjectsPage() {
  const {
    subjects,
    loadingSubjects,
    progress,
    loadingProgress,
    currentMidtermId,
    currentMidtermName,
    needsClass,
  } = useWorkspaceScope();
  const [query, setQuery] = useState('');

  const rows = useMemo(() => {
    const stats = new Map(
      (progress?.subjects ?? []).map((subject) => [subject.subjectId, subject]),
    );
    return subjects
      .map((subject) => {
        const stat = stats.get(subject.id);
        return {
          id: subject.id,
          name: subject.name,
          description: subject.description,
          attempts: stat?.attempts ?? 0,
          accuracy: stat?.accuracy ?? 0,
          weakest: stat?.weakestConcept ?? null,
        };
      })
      .filter((row) => row.name.toLowerCase().includes(query.trim().toLowerCase()));
  }, [subjects, progress, query]);

  if (needsClass) {
    return (
      <AccessGate
        title="Class access required"
        description="Verify your class enrollment code to see the subjects assigned to your class."
        action="class"
      />
    );
  }

  const totalAttempts = [...(progress?.subjects ?? [])].reduce(
    (sum, subject) => sum + subject.attempts,
    0,
  );
  const weighted = totalAttempts
    ? Math.round(
        [...(progress?.subjects ?? [])].reduce(
          (sum, subject) => sum + subject.accuracy * subject.attempts,
          0,
        ) / totalAttempts,
      )
    : 0;

  return (
    <WorkspacePage
      icon={BookOpen}
      title="My subjects"
      description="Everything in your current exam period, including subjects without attempts yet."
      meta={
        <span className="rounded-full bg-primary-soft px-2.5 py-0.5 font-medium text-primary">
          {currentMidtermName}
        </span>
      }
      actions={
        <Link
          href={scopeHref('/practice', { midtermId: currentMidtermId })}
          className={cn(buttonVariants({ size: 'sm' }), 'h-9 min-h-9 px-3')}
        >
          Practice all <ArrowRight aria-hidden />
        </Link>
      }
    >
      <KpiRow>
        <Kpi label="Subjects" value={subjects.length} icon={BookOpen} loading={loadingSubjects} />
        <Kpi
          label="Attempts"
          value={totalAttempts}
          icon={Layers3}
          tone="muted"
          loading={loadingProgress}
        />
        <Kpi
          label="Average accuracy"
          value={totalAttempts ? formatPercent(weighted) : '—'}
          icon={GraduationCap}
          tone="success"
          loading={loadingProgress}
        />
        <Kpi label="Midterm" value={currentMidtermName} icon={Layers3} tone="primary" />
      </KpiRow>

      <Panel
        title="Subjects"
        description="Open a subject to practice it directly."
        count={rows.length}
        flush
        actions={
          <label className="relative block w-44 sm:w-56">
            <span className="sr-only">Search subjects</span>
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search subjects"
              className="h-8 w-full rounded-lg border border-border bg-surface pl-8 pr-2.5 text-fluid-2xs outline-none focus:border-primary/50"
            />
          </label>
        }
      >
        {loadingSubjects || loadingProgress ? (
          <div className="card-body space-y-2">
            {[0, 1, 2, 3].map((key) => (
              <div key={key} className="h-16 animate-pulse rounded-lg bg-muted" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <div className="card-body">
            <Empty
              icon={BookOpen}
              title={query ? 'No subjects match that search.' : 'No subjects assigned yet.'}
              description="Subjects appear here once an administrator assigns them to your class."
            />
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((row) => (
              <li key={row.id} className="min-w-0 px-4 py-3 sm:px-5">
                <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate t-body font-medium" title={row.name}>
                      {row.name}
                    </p>
                    <p className="mt-0.5 line-clamp-2 t-meta text-muted-foreground">
                      {row.description || 'No description provided.'}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Link
                      href={scopeHref('/topics', {
                        subjectIds: [row.id],
                        midtermId: currentMidtermId,
                      })}
                      className={cn(
                        buttonVariants({ variant: 'outline', size: 'sm' }),
                        'h-9 min-h-9 px-3',
                      )}
                    >
                      Topics
                    </Link>
                    <Link
                      href={scopeHref('/practice', {
                        subjectIds: [row.id],
                        midtermId: currentMidtermId,
                      })}
                      className={cn(buttonVariants({ size: 'sm' }), 'h-9 min-h-9 px-3')}
                    >
                      Practice
                    </Link>
                  </div>
                </div>
                <dl className="mt-2 grid grid-cols-3 gap-2 text-fluid-2xs">
                  <div className="min-w-0">
                    <dt className="text-muted-foreground">Attempts</dt>
                    <dd className="truncate font-medium tabular-nums">{row.attempts}</dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-muted-foreground">Accuracy</dt>
                    <dd className="truncate font-medium tabular-nums">
                      {formatPercent(row.accuracy)}
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-muted-foreground">Weakest concept</dt>
                    <dd className="truncate font-medium" title={row.weakest ?? undefined}>
                      {row.weakest ?? '—'}
                    </dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </WorkspacePage>
  );
}
