"use client";

import { useQuizBlueprint } from "app-frontend";
import { BookOpen, Layers3 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";

export function QuestionBankView() {
  const { data, isLoading, isError } = useQuizBlueprint();

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Question bank blueprint</h2>
          <p className="text-sm text-muted-foreground">
            Topic areas, question counts and their weight in a graded paper.
          </p>
        </div>
        <Badge variant="primary">
          <BookOpen className="size-3" />
          {data ? `${data.totalQuestions} questions` : "Loading…"}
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
                  <div className="flex shrink-0 items-center gap-6 sm:w-64">
                    <div className="flex-1 space-y-1.5">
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
