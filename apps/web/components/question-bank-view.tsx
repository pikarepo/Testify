"use client";

import { useMe, useQuizBlueprint } from "app-frontend";
import { BookOpen, GraduationCap, Layers3, Target } from "lucide-react";
import { AccessGate } from "@/components/access-gate";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { useSignedIn } from "@/lib/use-auth-view";

export function QuestionBankView() {
  const signedIn = useSignedIn();
  const { data: profile } = useMe();
  const { data, isLoading, isError } = useQuizBlueprint();

  if (!signedIn) {
    return (
      <AccessGate
        icon={Target}
        action="signin"
        title="Sign in to see the question bank"
        description="Topic areas, question counts and their weight in a graded paper are available after you sign in."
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

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">
            Question bank blueprint
          </h2>
          <p className="text-sm text-muted-foreground">
            Topic areas, question counts and their weight in a graded paper.
          </p>
        </div>
        <Badge variant="primary" className="w-fit">
          <BookOpen className="size-3" />
          {isLoading
            ? "Loading…"
            : data
              ? `${data.totalQuestions} questions`
              : "Unavailable"}
        </Badge>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Topic areas</CardTitle>
          <CardDescription>
            Weights are set in the question bank and used to allocate questions in each paper.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-2">
              {[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-16 w-full" />)}
            </div>
          ) : isError || !data?.categories.length ? (
            <p className="py-12 text-center text-sm text-muted-foreground">
              The question bank is not available right now.
            </p>
          ) : (
            <div className="divide-y divide-border">
              {data.categories.map((category) => (
                <div
                  key={category.id}
                  className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary">
                      <Layers3 className="size-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="font-medium">{category.name}</p>
                      <p className="text-sm text-muted-foreground">{category.description}</p>
                    </div>
                  </div>
                  <div className="flex w-full min-w-0 shrink-0 items-center gap-3 sm:w-64 sm:gap-6">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex justify-between text-xs text-muted-foreground">
                        <span>Weight</span>
                        <span>{category.weightPercent}%</span>
                      </div>
                      <Progress value={category.weightPercent} />
                    </div>
                    <Badge variant="muted" className="shrink-0">
                      {category.questionCount} Q
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
