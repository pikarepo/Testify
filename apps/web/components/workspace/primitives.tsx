"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Shared focus treatment for every interactive workspace element. */
export const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

const tones = {
  neutral: "bg-muted text-muted-foreground",
  primary: "bg-primary-soft text-primary",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-destructive-soft text-destructive",
} as const;

const dots = {
  neutral: "bg-muted-foreground/60",
  primary: "bg-primary",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-destructive",
} as const;

export function StatusPill({
  tone = "neutral",
  children,
  className,
}: {
  tone?: keyof typeof tones;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1.5 rounded-full px-2 py-0.5 text-fluid-2xs font-medium",
        tones[tone],
        className,
      )}
    >
      {tone !== "neutral" && (
        <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", dots[tone])} />
      )}
      <span className="inline-flex min-w-0 items-center gap-1 truncate [&>svg]:shrink-0">
        {children}
      </span>
    </span>
  );
}
