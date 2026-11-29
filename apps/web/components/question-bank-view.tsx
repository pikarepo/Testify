"use client";

import { useMe, useSubjects, useQuizBlueprint } from "app-frontend";
import { BookOpen, GraduationCap, Layers3, LibraryBig } from "lucide-react";
import { useState } from "react";
import { AccessGate } from "@/components/access-gate";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { groupTopicsByChapter } from "@/lib/topics";
import { useSignedIn } from "@/lib/use-auth-view";
import { cn } from "@/lib/utils";

export function QuestionBankView() {
  const signedIn = useSignedIn();
  const { data: profile } = useMe();
  const classId = profile?.classId ?? undefined;
  const { data: subjects = [], isLoading: loadingSubjects } = useSubjects(classId);
  const [subjectId, setSubjectId] = useState("");
  const activeSubjectId = subjectId || subjects[0]?.id;
  const { data, isLoading, isError } = useQuizBlueprint(activeSubjectId ? { subjectId: activeSubjectId } : {});

  if (!signedIn) {
    return (
      <AccessGate
        icon={LibraryBig}
        action="signin"
        title="Sign in to see the question bank"
        description="Subject, chapter, and topic question counts are available after you sign in."
      />
    );
  }

  if (profile?.role === "student" && !profile.classId) {
    return (
      <AccessGate
        icon={GraduationCap}
        action="class"
        title="Choose your class"
        description="The question bank follows your class. Pick your semester and class to see its blueprint."
      />
    );
  }

  const groups = groupTopicsByChapter(data?.categories ?? []);
  const selectedSubject = subjects.find((s) => s.id === activeSubjectId);

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Question bank</h1>
          <p className="text-sm text-muted-foreground sm:text-base">
            Subject and chapter-based blueprint for your enrolled class.
          </p>
        </div>
        <Badge variant="primary" className="w-fit">
          <BookOpen className="size-3" />
          {isLoading ? "Loading…" : `${data?.totalQuestions ?? 0} questions`}
        </Badge>
      </header>

      <div className="grid gap-5 xl:grid-cols-[280px_1fr]">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-base">Subjects</CardTitle>
            <CardDescription>Select a subject to view its chapters.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {loadingSubjects ? [0,1,2,3].map((i) => <Skeleton key={i} className="h-12 w-full" />) : subjects.length ? subjects.map((s) => (
              <button key={s.id} type="button" onClick={() => setSubjectId(s.id)}
                className={cn("w-full rounded-lg border px-3 py-2.5 text-left text-sm transition-colors", activeSubjectId === s.id ? "border-primary bg-primary-soft text-primary" : "border-border hover:bg-muted/50")}>
                <div className="font-medium">{s.name}</div>
              </button>
            )) : <p className="text-sm text-muted-foreground">No subjects in your class.</p>}
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader>
            <CardTitle className="text-lg">{selectedSubject?.name ?? "Blueprint"}</CardTitle>
            <CardDescription>Chapters and topics, with question counts and weight.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {isLoading ? [0,1,2,3].map((i) => <Skeleton key={i} className="h-20 w-full" />) : isError ? (
              <p className="py-10 text-center text-sm text-muted-foreground">Question bank unavailable.</p>
            ) : groups.length ? groups.map((group) => (
              <section key={group.chapter} className="rounded-xl border border-border p-4">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold">{group.chapter}</h2>
                  <Badge variant="muted">{group.topics.length} topics</Badge>
                </div>
                <div className="space-y-3">
                  {group.topics.map((topic) => (
                    <div key={topic.id} className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex min-w-0 items-start gap-3">
                        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary"><Layers3 className="size-4" /></span>
                        <div className="min-w-0">
                          <p className="text-sm font-medium">{topic.topicName}</p>
                          <p className="text-xs text-muted-foreground">{topic.questionCount} questions</p>
                        </div>
                      </div>
                      <div className="flex w-full items-center gap-3 sm:w-56">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex justify-between text-[11px] text-muted-foreground"><span>Weight</span><span>{topic.weightPercent}%</span></div>
                          <Progress value={topic.weightPercent} />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )) : <p className="py-10 text-center text-sm text-muted-foreground">No topics available for this subject.</p>}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
