'use client';

import { useAnalyticsOverview, useQuizBlueprint } from 'app-frontend';
import {
  BookOpen,
  ChartNoAxesCombined,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  FolderOpen,
  KeyRound,
  Target,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { formatPercent } from '@/lib/format';
import { cn } from '@/lib/utils';

const QUESTION_KIND_LABELS: Record<string, string> = {
  mcq: 'MCQs',
  multiple_choice: 'MCQs',
  short_answer: 'Short Q/A',
  long_answer: 'Long Q/A',
};

function questionKindLabel(key: string, fallback: string) {
  return QUESTION_KIND_LABELS[key] ?? fallback;
}

export function AdminOverview() {
  const { data: overview, isLoading } = useAnalyticsOverview();
  const { data: blueprint } = useQuizBlueprint();
  // Optional until every analytics backend exposes the review backlog.
  const pendingReviewCount = (
    overview as (typeof overview & { pendingReviewCount?: number }) | undefined
  )?.pendingReviewCount;

  const cards = [
    {
      label: 'Students',
      value: overview ? String(overview.studentCount) : '—',
      icon: Users,
      tone: 'bg-primary-soft text-primary',
    },
    {
      label: 'Attempts',
      value: overview ? String(overview.attemptCount) : '—',
      icon: Target,
      tone: 'bg-accent text-accent-foreground',
    },
    {
      label: 'Class accuracy',
      value: formatPercent(overview?.accuracy),
      icon: ChartNoAxesCombined,
      tone: 'bg-success-soft text-success',
    },
    {
      label: 'Average score',
      value: formatPercent(overview?.averageScore),
      icon: BookOpen,
      tone: 'bg-secondary text-secondary-foreground',
    },
    ...(typeof pendingReviewCount === 'number'
      ? [
          {
            label: 'Pending review',
            value: String(pendingReviewCount),
            icon: ClipboardCheck,
            tone: 'bg-warning-soft text-warning',
          },
        ]
      : []),
  ];

  const quickActions = [
    {
      href: '/admin/questions',
      label: 'Add questions',
      hint: 'Grow the question bank',
      icon: BookOpen,
      tone: 'bg-primary-soft text-primary',
    },
    {
      href: '/admin/content',
      label: 'Upload content',
      hint: 'PDFs, images and archives',
      icon: FolderOpen,
      tone: 'bg-accent text-accent-foreground',
    },
    {
      href: '/admin/enrollment',
      label: 'Share a class code',
      hint: 'Enroll a new section',
      icon: KeyRound,
      tone: 'bg-success-soft text-success',
    },
    {
      href: '/admin/attempts',
      label: 'Review attempts',
      hint: 'Grade written answers',
      icon: ClipboardList,
      tone: 'bg-warning-soft text-warning',
    },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">Class overview</h2>
          <p className="text-sm text-muted-foreground">
            Live analytics across students, subjects, and graded attempts.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge variant="primary">{blueprint?.subjects?.length ?? 0} subjects</Badge>
          <Badge variant="muted">{blueprint?.categories.length ?? 0} topics</Badge>
        </div>
      </header>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => (
          <Card key={card.label}>
            <CardContent className="space-y-3 pt-5">
              <div className={cn('grid size-10 place-items-center rounded-lg', card.tone)}>
                <card.icon className="size-5" />
              </div>
              {isLoading ? (
                <Skeleton className="h-8 w-20" />
              ) : (
                <p className="text-2xl font-semibold tracking-tight">{card.value}</p>
              )}
              <p className="text-sm text-muted-foreground">{card.label}</p>
            </CardContent>
          </Card>
        ))}
      </section>

      <section aria-labelledby="quick-actions" className="space-y-3">
        <h2 id="quick-actions" className="text-lg font-semibold tracking-tight">
          Quick actions
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {quickActions.map((action) => (
            <Link
              key={action.href}
              href={action.href}
              className="group flex items-center gap-3 rounded-xl border border-border bg-card p-4 shadow-sm transition-colors hover:border-primary/40 hover:bg-primary-soft/40"
            >
              <span
                className={cn('grid size-9 shrink-0 place-items-center rounded-lg', action.tone)}
              >
                <action.icon className="size-4" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{action.label}</span>
                <span className="block truncate text-xs text-muted-foreground">{action.hint}</span>
              </span>
              <ChevronRight
                className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                aria-hidden
              />
            </Link>
          ))}
        </div>
      </section>

      <section className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Hardest concepts</CardTitle>
            <CardDescription>Where the class is losing the most marks</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {isLoading ? (
              [0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-12 w-full" />)
            ) : overview?.hardestConcepts?.length ? (
              overview.hardestConcepts.slice(0, 7).map((concept) => (
                <div
                  key={`${concept.categoryId}-${concept.concept}`}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{concept.concept}</p>
                    <p className="truncate text-sm text-muted-foreground">{concept.categoryName}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-medium">{formatPercent(concept.percentage)}</p>
                    <Badge variant="warning" className="capitalize">
                      {concept.gapLevel}
                    </Badge>
                  </div>
                </div>
              ))
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No response data yet. Analytics appear after students submit tests.
              </p>
            )}
          </CardContent>
        </Card>

        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Accuracy by topic</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {overview?.byCategory?.length ? (
                overview.byCategory.slice(0, 6).map((stat) => (
                  <div key={stat.key} className="space-y-1.5">
                    <div className="flex justify-between gap-3 text-sm">
                      <span className="truncate">{stat.label}</span>
                      <span className="text-muted-foreground">
                        {formatPercent(stat.percentage)}
                      </span>
                    </div>
                    <Progress value={stat.percentage} />
                  </div>
                ))
              ) : (
                <p className="py-4 text-center text-sm text-muted-foreground">No data yet.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Accuracy by difficulty</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {overview?.byDifficulty?.length ? (
                overview.byDifficulty.map((stat) => (
                  <div key={stat.key} className="space-y-1.5">
                    <div className="flex justify-between gap-3 text-sm">
                      <span className="capitalize">{stat.label}</span>
                      <span className="text-muted-foreground">
                        {formatPercent(stat.percentage)}
                      </span>
                    </div>
                    <Progress value={stat.percentage} />
                  </div>
                ))
              ) : (
                <p className="py-4 text-center text-sm text-muted-foreground">No data yet.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Accuracy by question kind</CardTitle>
              <CardDescription>Multiple choice and written answers compared</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {overview?.byQuestionKind?.length ? (
                overview.byQuestionKind.map((stat) => (
                  <div key={stat.key} className="space-y-1.5">
                    <div className="flex justify-between gap-3 text-sm">
                      <span>{questionKindLabel(stat.key, stat.label)}</span>
                      <span className="text-muted-foreground">
                        {formatPercent(stat.percentage)}
                      </span>
                    </div>
                    <Progress value={stat.percentage} />
                  </div>
                ))
              ) : (
                <p className="py-4 text-center text-sm text-muted-foreground">No data yet.</p>
              )}
            </CardContent>
          </Card>
        </div>
      </section>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Subjects and question bank</CardTitle>
          <CardDescription>
            Coverage across subjects and topics in the current blueprint.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {(blueprint?.subjects ?? []).map((subject) => (
              <div key={subject.id} className="rounded-lg border border-border px-3 py-3">
                <p className="truncate text-sm font-medium">{subject.name}</p>
                <p className="mt-1 text-sm text-muted-foreground">Active in class blueprint</p>
              </div>
            ))}
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {blueprint?.categories.slice(0, 9).map((category) => (
              <div
                key={category.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2"
              >
                <span className="truncate text-sm">{category.name}</span>
                <Badge variant="muted">{category.questionCount}</Badge>
              </div>
            ))}
          </div>
          <Link
            href="/admin/catalog"
            className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'min-h-11')}
          >
            Manage catalog
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
