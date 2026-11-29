"use client";

import { useMyAssignments, useMidterms, useMe } from "app-frontend";
import { CalendarClock, CheckCircle2, Clock3, FileText, Play } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { AccessGate } from "@/components/access-gate";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate } from "@/lib/format";
import { useSignedIn } from "@/lib/use-auth-view";
import { cn } from "@/lib/utils";

type Filter = "all" | "active" | "upcoming" | "past";

export function AssignmentsView() {
  const signedIn = useSignedIn();
  const { data: profile } = useMe();
  const classId = profile?.classId ?? undefined;
  const { data: assignments = [], isLoading } = useMyAssignments(Boolean(classId));
  const { data: midterms = [] } = useMidterms(classId ? { classId } : {}, Boolean(classId));
  const [filter, setFilter] = useState<Filter>("all");
  const [midtermId, setMidtermId] = useState("");

  const [now] = useState(() => Date.now());
  const enriched = useMemo(() => assignments.map((a) => {
    const due = a.dueAt ? new Date(a.dueAt).getTime() : null;
    const past = due !== null && due < now;
    const upcoming = due !== null && due >= now;
    return { ...a, past, upcoming };
  }), [assignments, now]);

  const filtered = enriched.filter((a) => {
    if (midtermId && a.midtermId !== midtermId) return false;
    if (filter === "active") return a.isActive && !a.past;
    if (filter === "upcoming") return a.isActive && a.upcoming;
    if (filter === "past") return a.past || !a.isActive;
    return true;
  });

  if (!signedIn) return <AccessGate icon={CalendarClock} action="signin" title="Sign in to view assignments" description="Your assigned quizzes and deadlines are available after sign-in." />;
  if (profile?.role === "student" && !profile.classId) return <AccessGate icon={FileText} action="class" title="Choose your class" description="Assignments are assigned to your class. Select your semester and class to see them." />;

  const counts = {
    all: enriched.length,
    active: enriched.filter((a) => a.isActive && !a.past).length,
    upcoming: enriched.filter((a) => a.isActive && a.upcoming).length,
    past: enriched.filter((a) => a.past || !a.isActive).length,
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Assignments</h1>
          <p className="text-sm text-muted-foreground sm:text-base">All quizzes assigned to you, with deadlines and status.</p>
        </div>
        <Link href="/test" className={cn(buttonVariants(), "w-full sm:w-auto")}><Play /> Open test center</Link>
      </header>

      <div className="grid gap-3 sm:grid-cols-4">
        {([
          ["all", "Total", counts.all],
          ["active", "Active", counts.active],
          ["upcoming", "With deadline", counts.upcoming],
          ["past", "Past/closed", counts.past],
        ] as const).map(([key, label, value]) => (
          <button key={key} type="button" onClick={() => setFilter(key)} className={cn("rounded-xl border p-4 text-left transition-colors", filter === key ? "border-primary bg-primary-soft" : "border-border bg-card hover:bg-muted/50")}>
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="mt-1 text-2xl font-semibold tracking-tight">{value}</p>
          </button>
        ))}
      </div>

      <Card>
        <CardHeader className="flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-lg">Assignment list</CardTitle>
            <CardDescription>Filter by midterm to focus your exam prep.</CardDescription>
          </div>
          <select className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm sm:w-64" value={midtermId} onChange={(e) => setMidtermId(e.target.value)}>
            <option value="">All midterms</option>
            {midterms.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </CardHeader>
        <CardContent className="space-y-3">
          {isLoading ? [0,1,2,3].map((i) => <Skeleton key={i} className="h-24 w-full" />) : filtered.length ? filtered.map((a) => (
            <div key={a.id} className="flex flex-col gap-4 rounded-xl border border-border p-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium">{a.title}</p>
                  <Badge variant={a.isActive && !a.past ? "success" : "muted"}>{a.isActive && !a.past ? "Active" : a.past ? "Past due" : "Closed"}</Badge>
                  {a.midtermName && <Badge variant="outline">{a.midtermName}</Badge>}
                </div>
                <p className="text-sm text-muted-foreground">{a.description || "No description provided."}</p>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1"><FileText className="size-3.5" />{a.subjectName ?? "Subject"}</span>
                  <span className="inline-flex items-center gap-1"><CheckCircle2 className="size-3.5" />{a.questionCount} questions</span>
                  <span className="inline-flex items-center gap-1"><Clock3 className="size-3.5" />{a.dueAt ? `Due ${formatDate(a.dueAt)}` : "No due date"}</span>
                </div>
              </div>
              <div className="flex shrink-0 gap-2 sm:flex-col">
                <Link href="/test" className={cn(buttonVariants({ size: "sm" }), "flex-1 sm:flex-none")}><Play /> Start</Link>
                <Link href="/practice" className={cn(buttonVariants({ size: "sm", variant: "outline" }), "flex-1 sm:flex-none")}>Practice</Link>
              </div>
            </div>
          )) : (
            <div className="py-10 text-center">
              <CalendarClock className="mx-auto size-10 text-muted-foreground/50" />
              <p className="mt-3 font-medium">No assignments found</p>
              <p className="text-sm text-muted-foreground">Try changing the filter, or check back when your instructor assigns a quiz.</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
