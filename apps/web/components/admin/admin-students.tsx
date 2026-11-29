"use client";

import {
  useStudentAttempts,
  useStudentReport,
  useStudents,
} from "app-frontend";
import { ChevronLeft, ChevronRight, Search, Users, X } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate, formatPercent, initials } from "@/lib/format";

export function AdminStudents() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [studentId, setStudentId] = useState<string | null>(null);

  const { data, isLoading } = useStudents({ search, page, limit: 15 });
  const { data: report, isLoading: loadingReport } = useStudentReport(studentId ?? "");
  const { data: studentAttempts } = useStudentAttempts(studentId ?? "");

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
            <CardDescription>
              {data?.meta.total ?? 0} students registered
            </CardDescription>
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
              className="pl-9"
            />
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-2">
              {[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-14 w-full" />)}
            </div>
          ) : data?.data.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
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
                          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary-soft text-xs font-semibold text-primary">
                            {initials(item.student.fullName)}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-medium">{item.student.fullName}</p>
                            <p className="truncate text-xs text-muted-foreground">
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
              <span>Page {data.meta.page} of {data.meta.totalPages}</span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!data.meta.hasPrevPage}
                  onClick={() => setPage((value) => value - 1)}
                >
                  <ChevronLeft /> Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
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
        <div className="fixed inset-0 z-50 overflow-y-auto bg-foreground/40 p-3 backdrop-blur-sm sm:p-4">
          <Card className="mx-auto max-w-3xl">
            <CardHeader className="flex-row items-center justify-between gap-2">
              <div className="min-w-0">
                <CardTitle className="text-lg">Student report</CardTitle>
                <CardDescription>
                  {report?.student.fullName ?? "Loading…"} ·{" "}
                  {report?.student.email ?? ""}
                </CardDescription>
              </div>
              <Button variant="ghost" size="icon" onClick={() => setStudentId(null)} aria-label="Close report">
                <X />
              </Button>
            </CardHeader>
            <CardContent className="space-y-5">
              {loadingReport ? (
                [0, 1, 2].map((i) => <Skeleton key={i} className="h-20 w-full" />)
              ) : report ? (
                <>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {[
                      { label: "Attempts", value: report.totals.attempts },
                      { label: "Accuracy", value: `${Math.round(report.totals.accuracy)}%` },
                      { label: "Average", value: `${Math.round(report.totals.averageScore)}%` },
                      { label: "Best", value: `${Math.round(report.totals.bestScore)}%` },
                    ].map((item) => (
                      <div key={item.label} className="rounded-lg bg-muted p-3 text-center">
                        <p className="text-xl font-semibold">{item.value}</p>
                        <p className="text-xs text-muted-foreground">{item.label}</p>
                      </div>
                    ))}
                  </div>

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
                            <Badge variant={attempt.percentage >= 50 ? "success" : "destructive"}>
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
