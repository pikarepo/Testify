'use client';

import { useStudentAttempts, useStudentReport, useStudents } from 'app-frontend';
import { ChevronLeft, ChevronRight, Search, Users, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDate, formatPercent, initials } from '@/lib/format';

const QUESTION_KIND_LABELS: Record<string, string> = {
  mcq: 'MCQs',
  multiple_choice: 'MCQs',
  short_answer: 'Short Q/A',
  long_answer: 'Long Q/A',
};

export function AdminStudents() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [studentId, setStudentId] = useState<string | null>(null);

  const { data, isLoading } = useStudents({ search, page, limit: 15 });
  const { data: report, isLoading: loadingReport } = useStudentReport(studentId ?? '');
  const { data: studentAttempts } = useStudentAttempts(studentId ?? '');

  useEffect(() => {
    if (!studentId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setStudentId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [studentId]);

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">Students</h2>
        <p className="text-sm text-muted-foreground">
          Search the roster and open a student&apos;s full report.
        </p>
      </header>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-lg">Roster</CardTitle>
            <CardDescription>{data?.meta.total ?? 0} students registered</CardDescription>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Search by name or email"
              aria-label="Search students"
              className="h-11 pl-9"
            />
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-2">
              {[0, 1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className="h-14 w-full" />
              ))}
            </div>
          ) : data?.data.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-sm text-muted-foreground">
                    <th className="px-3 py-2 font-medium">Student</th>
                    <th className="hidden px-3 py-2 font-medium sm:table-cell">Attempts</th>
                    <th className="hidden px-3 py-2 font-medium md:table-cell">Average</th>
                    <th className="hidden px-3 py-2 font-medium md:table-cell">Accuracy</th>
                    <th className="hidden px-3 py-2 font-medium lg:table-cell">Last active</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.data.map((item) => (
                    <tr key={item.student.id} className="hover:bg-muted/50">
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-3">
                          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary-soft text-xs font-semibold text-primary sm:text-sm">
                            {initials(item.student.fullName)}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-medium">{item.student.fullName}</p>
                            <p className="truncate text-sm text-muted-foreground">
                              {item.student.email}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="hidden px-3 py-3 sm:table-cell">{item.attemptCount}</td>
                      <td className="hidden px-3 py-3 md:table-cell">
                        {formatPercent(item.averageScore)}
                      </td>
                      <td className="hidden px-3 py-3 md:table-cell">
                        {formatPercent(item.accuracy)}
                      </td>
                      <td className="hidden px-3 py-3 text-muted-foreground lg:table-cell">
                        {formatDate(item.lastAttemptAt)}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="min-h-11"
                          onClick={() => setStudentId(item.student.id)}
                        >
                          Report
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2 py-12 text-center">
              <Users className="size-8 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">No students found.</p>
            </div>
          )}

          {data && data.meta.totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-4 text-sm text-muted-foreground">
              <span>
                Page {data.meta.page} of {data.meta.totalPages}
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="min-h-11"
                  disabled={!data.meta.hasPrevPage}
                  onClick={() => setPage((value) => value - 1)}
                >
                  <ChevronLeft /> Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="min-h-11"
                  disabled={!data.meta.hasNextPage}
                  onClick={() => setPage((value) => value + 1)}
                >
                  Next <ChevronRight />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {studentId && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-foreground/40 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur-sm sm:p-4">
          <Card
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-student-report-title"
            className="mx-auto max-w-3xl"
          >
            <CardHeader className="sticky top-0 z-10 flex-row items-center justify-between gap-2 rounded-t-xl border-b border-border bg-card px-3 py-3 sm:px-5 sm:py-4">
              <div className="min-w-0">
                <CardTitle id="admin-student-report-title" className="text-lg">
                  Student report
                </CardTitle>
                <CardDescription>
                  {report?.student.fullName ?? 'Loading…'} · {report?.student.email ?? ''}
                </CardDescription>
              </div>
              <Button
                variant="outline"
                size="icon"
                className="min-h-11 min-w-11 shrink-0"
                onClick={() => setStudentId(null)}
                aria-label="Close report"
              >
                <X />
              </Button>
            </CardHeader>
            <CardContent className="space-y-5 pb-[calc(1rem+env(safe-area-inset-bottom))]">
              {loadingReport ? (
                [0, 1, 2].map((i) => <Skeleton key={i} className="h-20 w-full" />)
              ) : report ? (
                <>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {[
                      { label: 'Attempts', value: report.totals.attempts },
                      { label: 'Accuracy', value: `${Math.round(report.totals.accuracy)}%` },
                      { label: 'Average', value: `${Math.round(report.totals.averageScore)}%` },
                      { label: 'Best', value: `${Math.round(report.totals.bestScore)}%` },
                      ...(typeof report.totals.pendingReviewCount === 'number'
                        ? [
                            {
                              label: 'Pending review',
                              value: report.totals.pendingReviewCount,
                            },
                          ]
                        : []),
                    ].map((item) => (
                      <div key={item.label} className="rounded-lg bg-muted p-3 text-center">
                        <p className="text-xl font-semibold">{item.value}</p>
                        <p className="text-sm text-muted-foreground">{item.label}</p>
                      </div>
                    ))}
                  </div>

                  {Boolean(report.totals.pendingReviewCount) && (
                    <Badge variant="warning">
                      {report.totals.pendingReviewCount} written answers awaiting review
                    </Badge>
                  )}

                  <div className="space-y-2">
                    <h3 className="text-sm font-semibold">Concept gaps</h3>
                    {report.weakestConcepts.slice(0, 5).map((concept) => (
                      <div key={concept.concept} className="space-y-1">
                        <div className="flex justify-between text-sm">
                          <span className="truncate">{concept.concept}</span>
                          <span className="text-muted-foreground">
                            {formatPercent(concept.percentage)}
                          </span>
                        </div>
                        <Progress value={concept.percentage} />
                      </div>
                    ))}
                    {!report.weakestConcepts.length && (
                      <p className="text-sm text-muted-foreground">No concept data yet.</p>
                    )}
                  </div>

                  {report.byQuestionKind?.length ? (
                    <div className="space-y-2">
                      <h3 className="text-sm font-semibold">Accuracy by question kind</h3>
                      {report.byQuestionKind.map((stat) => (
                        <div key={stat.key} className="space-y-1.5">
                          <div className="flex justify-between gap-3 text-sm">
                            <span className="truncate">
                              {QUESTION_KIND_LABELS[stat.key] ?? stat.label}
                            </span>
                            <span className="text-muted-foreground">
                              {formatPercent(stat.percentage)}
                            </span>
                          </div>
                          <Progress value={stat.percentage} />
                        </div>
                      ))}
                    </div>
                  ) : null}

                  <div className="space-y-2">
                    <h3 className="text-sm font-semibold">Attempts</h3>
                    {studentAttempts?.length ? (
                      studentAttempts.map((attempt) => (
                        <div
                          key={attempt.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm"
                        >
                          <span>
                            {formatDate(attempt.startedAt)} · {attempt.questionCount} questions
                          </span>
                          <div className="flex items-center gap-2">
                            {attempt.voidedAt && <Badge variant="muted">Voided</Badge>}
                            {Boolean(attempt.pendingReviewCount) && (
                              <Badge variant="warning">
                                {attempt.pendingReviewCount} to review
                              </Badge>
                            )}
                            <Badge variant={attempt.percentage >= 50 ? 'success' : 'destructive'}>
                              {formatPercent(attempt.percentage)}
                            </Badge>
                          </div>
                        </div>
                      ))
                    ) : (
                      <p className="text-sm text-muted-foreground">No attempts yet.</p>
                    )}
                  </div>
                </>
              ) : (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Could not load this report.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
