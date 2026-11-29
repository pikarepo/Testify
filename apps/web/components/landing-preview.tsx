"use client";

import { Check, CircleHelp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** A static illustration: live questions are only available to enrolled students. */
const preview = {
  categoryName: "Electricity & Semiconductors",
  prompt: "Which material is commonly used to make semiconductor devices?",
  options: ["Copper", "Silicon", "Glass", "Silver"],
  correctOption: 1,
  difficulty: "medium",
};

export function LandingPreview() {
  return (
    <div className="relative">
      <div className="absolute -inset-4 rounded-3xl bg-gradient-to-br from-primary/10 via-transparent to-accent/20 blur-2xl" />
      <Card className="relative overflow-hidden shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3 sm:px-5 sm:py-4">
          <div className="flex items-center gap-2 text-sm font-medium">
            <span className="size-2 rounded-full bg-destructive/70" />
            <span className="size-2 rounded-full bg-warning" />
            <span className="size-2 rounded-full bg-success" />
            <span className="ml-2 text-muted-foreground sm:ml-3">Practice session</span>
          </div>
          <Badge variant="success">Instant feedback</Badge>
        </div>
        <CardContent className="space-y-4 pt-5 sm:space-y-5">
          <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
            <span className="truncate">{preview.categoryName}</span>
            <Badge variant="muted">{preview.difficulty}</Badge>
          </div>
          <p className="text-sm font-medium leading-relaxed">{preview.prompt}</p>
          <div className="grid gap-2">
            {preview.options.map((option, index) => (
              <div
                key={option}
                className={cn(
                  "flex items-center gap-3 rounded-lg border px-3 py-2.5 text-sm",
                  index === preview.correctOption
                    ? "border-success/40 bg-success-soft text-success"
                    : "border-border bg-surface",
                )}
              >
                <span className="grid size-5 place-items-center rounded-full border border-current text-[10px] font-semibold">
                  {String.fromCharCode(65 + index)}
                </span>
                <span className="line-clamp-1">{option}</span>
                {index === preview.correctOption && <Check className="ml-auto size-4" />}
              </div>
            ))}
          </div>
          <div className="flex items-center gap-2 rounded-lg bg-muted p-3 text-xs text-muted-foreground">
            <CircleHelp className="size-4 shrink-0" />
            Every answer comes with context, not just a mark.
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
