"use client";

import { usePractice } from "app-frontend";
import { Check, CircleHelp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export function LandingPreview() {
  const { data, isLoading } = usePractice({ count: 1, categoryIds: undefined });
  const question = data?.questions?.[0];

  return (
    <div className="relative">
      <div className="absolute -inset-4 rounded-3xl bg-gradient-to-br from-primary/10 via-transparent to-accent/20 blur-2xl" />
      <Card className="relative overflow-hidden shadow-xl">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div className="flex items-center gap-2 text-sm font-medium">
            <span className="size-2 rounded-full bg-destructive/70" />
            <span className="size-2 rounded-full bg-warning" />
            <span className="size-2 rounded-full bg-success" />
            <span className="ml-3 text-muted-foreground">Practice session</span>
          </div>
          <Badge variant="success">Instant feedback</Badge>
        </div>
        <CardContent className="space-y-5 pt-5">
          {isLoading || !question ? (
            <div className="space-y-3">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-16 w-full" />
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                <span className="truncate">{question.categoryName}</span>
                <Badge variant="muted">{question.difficulty}</Badge>
              </div>
              <p className="text-sm font-medium leading-relaxed">{question.prompt}</p>
              <div className="grid gap-2">
                {question.options.map((option, index) => (
                  <div
                    key={index}
                    className={cn(
                      "flex items-center gap-3 rounded-lg border px-3 py-2.5 text-sm",
                      index === question.correctOption
                        ? "border-success/40 bg-success-soft text-success"
                        : "border-border bg-surface",
                    )}
                  >
                    <span className="grid size-5 place-items-center rounded-full border border-current text-[10px] font-semibold">
                      {String.fromCharCode(65 + index)}
                    </span>
                    <span className="line-clamp-1">{option}</span>
                    {index === question.correctOption && <Check className="ml-auto size-4" />}
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-2 rounded-lg bg-muted p-3 text-xs text-muted-foreground">
                <CircleHelp className="size-4 shrink-0" />
                Every answer comes with context, not just a mark.
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
