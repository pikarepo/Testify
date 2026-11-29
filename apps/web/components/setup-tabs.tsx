"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export type SetupStep = "details" | "topics" | "start";

const steps = [
  { id: "details", label: "Details", hint: "Length & scope" },
  { id: "topics", label: "Topics", hint: "Choose focus" },
  { id: "start", label: "Start", hint: "Review & go" },
] as const satisfies ReadonlyArray<{ id: SetupStep; label: string; hint: string }>;

interface SetupTabsProps {
  step: SetupStep;
  onChange: (step: SetupStep) => void;
}

export function SetupTabs({ step, onChange }: SetupTabsProps) {
  const activeIndex = steps.findIndex((item) => item.id === step);

  return (
    <div
      role="tablist"
      aria-label="Setup steps"
      className="grid grid-cols-3 gap-1.5 rounded-xl border border-border bg-surface-muted p-1.5"
    >
      {steps.map((item, index) => {
        const active = item.id === step;
        const done = index < activeIndex;
        return (
          <button
            key={item.id}
            id={`setup-tab-${item.id}`}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls={`setup-panel-${item.id}`}
            onClick={() => onChange(item.id)}
            className={cn(
              "flex min-h-11 items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors",
              active
                ? "border-primary bg-primary-soft text-primary"
                : "border-transparent bg-card hover:border-border",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "grid size-5 shrink-0 place-items-center rounded-full border text-[10px] font-semibold",
                active
                  ? "border-primary bg-primary text-primary-foreground"
                  : done
                    ? "border-primary/50 bg-primary-soft text-primary"
                    : "border-input text-muted-foreground",
              )}
            >
              {done ? <Check className="size-3" /> : index + 1}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[11px] font-semibold sm:text-sm">
                {item.label}
              </span>
              <span className="hidden text-[10px] text-muted-foreground sm:block">
                {item.hint}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function SetupPanel({
  step,
  children,
}: {
  step: SetupStep;
  children: React.ReactNode;
}) {
  return (
    <div
      id={`setup-panel-${step}`}
      role="tabpanel"
      aria-labelledby={`setup-tab-${step}`}
      className="space-y-6"
    >
      {children}
    </div>
  );
}
