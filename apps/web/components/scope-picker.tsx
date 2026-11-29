"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

interface ScopeButtonProps {
  label: string;
  active: boolean;
  onClick: () => void;
}

function ScopeButton({ label, active, onClick }: ScopeButtonProps) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "flex min-h-10 items-start gap-2 rounded-md border px-2.5 py-2 text-left transition-colors",
        active
          ? "border-primary bg-primary-soft text-primary"
          : "border-border bg-card hover:bg-muted",
      )}
    >
      <span className="min-w-0 flex-1 break-words text-[11px] font-medium leading-snug">
        {label}
      </span>
      <span
        aria-hidden="true"
        className={cn(
          "mt-0.5 grid size-3.5 shrink-0 place-items-center rounded border",
          active ? "border-primary bg-primary text-primary-foreground" : "border-input",
        )}
      >
        {active && <Check className="size-3" />}
      </span>
    </button>
  );
}

interface ScopePickerProps {
  subjects: Array<{ id: string; name: string }>;
  chapters: Array<{ id: string; title: string }>;
  subjectId: string;
  chapterId: string;
  onSubjectChange: (id: string) => void;
  onChapterChange: (id: string) => void;
}

export function ScopePicker({
  subjects,
  chapters,
  subjectId,
  chapterId,
  onSubjectChange,
  onChapterChange,
}: ScopePickerProps) {
  return (
    <div className="grid gap-2.5 sm:grid-cols-2">
      <section className="rounded-lg border border-border bg-surface-muted p-2.5">
        <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          Subject
        </h4>
        <div className="grid gap-1.5">
          <ScopeButton
            label="All subjects"
            active={!subjectId}
            onClick={() => onSubjectChange("")}
          />
          {subjects.map((subject) => (
            <ScopeButton
              key={subject.id}
              label={subject.name}
              active={subjectId === subject.id}
              onClick={() => onSubjectChange(subject.id)}
            />
          ))}
        </div>
      </section>

      <section className="rounded-lg border border-border bg-surface-muted p-2.5">
        <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          Chapter
        </h4>
        <div className="grid gap-1.5">
          <ScopeButton
            label="Whole subject"
            active={!chapterId}
            onClick={() => onChapterChange("")}
          />
          {chapters.map((chapter) => (
            <ScopeButton
              key={chapter.id}
              label={chapter.title}
              active={chapterId === chapter.id}
              onClick={() => onChapterChange(chapter.id)}
            />
          ))}
        </div>
      </section>
    </div>
  );
}
