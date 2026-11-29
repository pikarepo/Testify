"use client";

import { useMe, useMidterms, useSubjects, useQuizBlueprint } from "app-frontend";
import { ArrowRight, BookOpen, GraduationCap, Layers3, LibraryBig } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AccessGate } from "@/components/access-gate";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { groupTopicsByChapter } from "@/lib/topics";
import { useSignedIn } from "@/lib/use-auth-view";
import { cn } from "@/lib/utils";

export function SubjectsView() {
  const signedIn = useSignedIn();
  const { data: profile } = useMe();
  const classId = profile?.classId ?? undefined;
  const { data: subjects = [], isLoading } = useSubjects(classId);
  const { data: midterms = [] } = useMidterms(classId ? { classId } : {}, Boolean(classId));
  const [selectedSubjectId, setSelectedSubjectId] = useState("");
  const [q, setQ] = useState("");
  const subjectId = selectedSubjectId || subjects[0]?.id;
  const { data: blueprint, isLoading: loadingBlueprint } = useQuizBlueprint(subjectId ? { subjectId } : {});
  const selectedSubject = subjects.find((s) => s.id === subjectId);

  if (!signedIn) return <AccessGate icon={BookOpen} action="signin" title="Sign in to view subjects" description="Your class subjects, chapters, and topics are available after sign-in." />;
  if (profile?.role === "student" && !profile.classId) return <AccessGate icon={GraduationCap} action="class" title="Choose your class" description="Subjects are assigned to your class. Select your semester and class to continue." />;

  const categories = (blueprint?.categories ?? []).filter((c) => `${c.name} ${c.description}`.toLowerCase().includes(q.toLowerCase()));
  const groups = groupTopicsByChapter(categories);

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">My Subjects</h1>
          <p className="text-sm text-muted-foreground sm:text-base">Browse subjects, chapters, and topics in your enrolled class.</p>
        </div>
        <Badge variant="primary" className="w-fit"><LibraryBig className="size-3.5" /> {subjects.length} subject{subjects.length === 1 ? "" : "s"}</Badge>
      </header>

      <div className="grid gap-5 xl:grid-cols-[320px_1fr]">
        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle className="text-base">Subjects</CardTitle><CardDescription>Select a subject to inspect its blueprint.</CardDescription></CardHeader>
            <CardContent className="space-y-2">
              {isLoading ? [0,1,2,3].map((i) => <Skeleton key={i} className="h-14 w-full" />) : subjects.length ? subjects.map((s) => (
                <button key={s.id} type="button" onClick={() => setSelectedSubjectId(s.id)} className={cn("w-full rounded-lg border px-3 py-3 text-left transition-colors", subjectId === s.id ? "border-primary bg-primary-soft" : "border-border hover:bg-muted/50")}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-sm font-medium">{s.name}</span>
                    {subjectId === s.id && <Badge variant="primary">Selected</Badge>}
                  </div>
                  {s.description && <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{s.description}</p>}
                </button>
              )) : <p className="py-4 text-sm text-muted-foreground">No subjects assigned to your class.</p>}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Midterms</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {midterms.length ? midterms.map((m) => (
                <div key={m.id} className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm">
                  <span className="min-w-0 truncate font-medium">{m.name}</span>
                  <Badge variant={m.isActive ? "success" : "muted"}>{m.isActive ? "Active" : "Planned"}</Badge>
                </div>
              )) : <p className="text-sm text-muted-foreground">No midterms configured.</p>}
            </CardContent>
          </Card>
        </div>

        <Card className="min-w-0">
          <CardHeader className="flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <CardTitle className="text-lg">{selectedSubject?.name ?? "Subject blueprint"}</CardTitle>
              <CardDescription>{selectedSubject?.description || "Chapters and topics available for practice and graded tests."}</CardDescription>
            </div>
            {subjectId && (
              <div className="flex w-full gap-2 sm:w-auto">
                <Link href={`/practice?subjectId=${subjectId}`} className={cn(buttonVariants({ size: "sm", variant: "outline" }), "flex-1 sm:flex-none")}>Practice</Link>
                <Link href={`/test?subjectId=${subjectId}`} className={cn(buttonVariants({ size: "sm" }), "flex-1 sm:flex-none")}>Test <ArrowRight /></Link>
              </div>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="relative max-w-md">
              <Layers3 className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search chapters or topics..." className="pl-9" aria-label="Search topics" />
            </div>

            {loadingBlueprint ? [0,1,2].map((i) => <Skeleton key={i} className="h-28 w-full" />) : groups.length ? groups.map((group) => (
              <section key={group.chapter} className="rounded-xl border border-border p-4">
                <div className="mb-3 flex items-start justify-between gap-2">
                  <h2 className="min-w-0 text-sm font-semibold">{group.chapter}</h2>
                  <Badge variant="muted" className="shrink-0">{group.topics.length} topics</Badge>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {group.topics.map((topic) => (
                    <div key={topic.id} className="rounded-lg border border-border bg-surface/40 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <p className="min-w-0 text-sm font-medium leading-snug">{topic.topicName}</p>
                        <span className="shrink-0 text-xs text-muted-foreground">{topic.questionCount} Q</span>
                      </div>
                      <div className="mt-2 flex items-center gap-2">
                        <Progress value={Math.min(100, topic.weightPercent)} className="h-1.5 flex-1" />
                        <span className="text-[11px] text-muted-foreground">{topic.weightPercent}%</span>
                      </div>
                      <div className="mt-3 flex gap-2">
                        <Link href={`/practice?topic=${topic.id}`} className={cn(buttonVariants({ size: "sm", variant: "ghost" }), "h-7 px-2 text-xs")}>Practice</Link>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )) : (
              <p className="py-10 text-center text-sm text-muted-foreground">{q ? "No topics match your search." : "Select a subject to see its blueprint."}</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
