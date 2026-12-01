"use client";

import type { QuizChapterOption, QuizSubjectOption } from "app-frontend";
import { BookOpen, Check, Layers3 } from "lucide-react";

import { focusRing } from "@/components/workspace/primitives";
import { cn } from "@/lib/utils";
import { Panel } from "./ui";

export const ALL_CHAPTERS = "__all__";

export function resolveChapterId(chapterId: string): string | undefined {
  return chapterId && chapterId !== ALL_CHAPTERS ? chapterId : undefined;
}

/**
 * Shared Subject and Chapter card picker for Practice and Graded Test.
 * Neither starts selected by default; clicking an active card unselects it.
 */
export function SubjectChapterPicker({
  subjects,
  chapters,
  subjectId,
  chapterId,
  loading = false,
  onSubjectChange,
  onChapterChange,
}: {
  subjects: QuizSubjectOption[];
  chapters: QuizChapterOption[];
  subjectId: string;
  chapterId: string;
  loading?: boolean;
  onSubjectChange: (nextSubjectId: string) => void;
  onChapterChange: (nextChapterId: string) => void;
}) {
  const totalChapterQuestions = chapters.reduce(
    (sum, chapter) => sum + chapter.questionCount,
    0,
  );
  const allChaptersActive = chapterId === ALL_CHAPTERS;

  return (
    <Panel
      title="Subject and chapter"
      description="Choose a subject and a chapter to load its topics."
    >
      <div className="space-y-5">
        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="t-label flex items-center gap-1.5">
              <BookOpen className="size-3.5" aria-hidden />
              Subject
            </span>
            <span className="t-meta text-muted-foreground">
              {subjectId ? "Selected" : "Required"}
            </span>
          </div>
          {loading && subjects.length === 0 ? (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2].map((key) => (
                <div key={key} className="h-12 animate-pulse rounded-xl bg-muted" />
              ))}
            </div>
          ) : subjects.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-surface-muted px-4 py-3 text-center">
              <p className="t-meta text-muted-foreground">No subjects available for your class.</p>
            </div>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {subjects.map((subject) => {
                const active = subjectId === subject.id;
                return (
                  <button
                    key={subject.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onSubjectChange(active ? "" : subject.id)}
                    className={cn(
                      focusRing,
                      "flex min-h-12 items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-start transition-colors",
                      active
                        ? "border-primary bg-primary-soft text-primary"
                        : "border-border bg-surface hover:bg-muted",
                    )}
                  >
                    <span
                      dir="auto"
                      className="min-w-0 flex-1 break-words text-fluid-sm font-medium leading-snug"
                    >
                      {subject.name}
                    </span>
                    <span
                      aria-hidden="true"
                      className={cn(
                        "grid size-4 shrink-0 place-items-center rounded-full border",
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-input",
                      )}
                    >
                      {active && <Check className="size-3" />}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="border-t border-border pt-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="t-label flex items-center gap-1.5">
              <Layers3 className="size-3.5" aria-hidden />
              Chapter
            </span>
            <span className="t-meta text-muted-foreground">
              {!subjectId ? "Pick a subject first" : chapterId ? "Selected" : "Required"}
            </span>
          </div>
          {!subjectId ? (
            <div className="rounded-xl border border-dashed border-border bg-surface-muted px-4 py-4 text-center">
              <p className="t-meta text-muted-foreground">
                Select a subject above to view its chapters.
              </p>
            </div>
          ) : loading && chapters.length === 0 ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {[0, 1].map((key) => (
                <div key={key} className="h-12 animate-pulse rounded-xl bg-muted" />
              ))}
            </div>
          ) : chapters.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-surface-muted px-4 py-4 text-center">
              <p className="t-meta text-muted-foreground">No chapters found for this subject.</p>
            </div>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                aria-pressed={allChaptersActive}
                onClick={() => onChapterChange(allChaptersActive ? "" : ALL_CHAPTERS)}
                className={cn(
                  focusRing,
                  "flex min-h-12 items-center justify-between gap-2.5 rounded-xl border px-3.5 py-2.5 text-start transition-colors",
                  allChaptersActive
                    ? "border-primary bg-primary-soft text-primary"
                    : "border-border bg-surface hover:bg-muted",
                )}
              >
                <span className="min-w-0 flex-1 break-words text-fluid-sm font-medium leading-snug">
                  All chapters
                </span>
                <span
                  className={cn(
                    "t-meta shrink-0 tabular-nums",
                    allChaptersActive ? "text-primary" : "text-muted-foreground",
                  )}
                >
                  {totalChapterQuestions} Qs
                </span>
                <span
                  aria-hidden="true"
                  className={cn(
                    "grid size-4 shrink-0 place-items-center rounded-full border",
                    allChaptersActive
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-input",
                  )}
                >
                  {allChaptersActive && <Check className="size-3" />}
                </span>
              </button>

              {chapters.map((chapter) => {
                const active = chapterId === chapter.id;
                return (
                  <button
                    key={chapter.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChapterChange(active ? "" : chapter.id)}
                    className={cn(
                      focusRing,
                      "flex min-h-12 items-center justify-between gap-2.5 rounded-xl border px-3.5 py-2.5 text-start transition-colors",
                      active
                        ? "border-primary bg-primary-soft text-primary"
                        : "border-border bg-surface hover:bg-muted",
                    )}
                  >
                    <span
                      dir="auto"
                      className="min-w-0 flex-1 break-words text-fluid-sm font-medium leading-snug"
                    >
                      {chapter.title}
                    </span>
                    <span
                      className={cn(
                        "t-meta shrink-0 tabular-nums",
                        active ? "text-primary" : "text-muted-foreground",
                      )}
                    >
                      {chapter.questionCount} Qs
                    </span>
                    <span
                      aria-hidden="true"
                      className={cn(
                        "grid size-4 shrink-0 place-items-center rounded-full border",
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-input",
                      )}
                    >
                      {active && <Check className="size-3" />}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </Panel>
  );
}
