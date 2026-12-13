'use client';

import type { QuizChapterOption, QuizSubjectOption } from 'app-frontend';
import type { Id } from 'app-shared';
import { BookOpen, Check, ChevronDown, Layers3 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { focusRing } from '@/components/workspace/primitives';
import { cn } from '@/lib/utils';

export const ALL_CHAPTERS = '__all__';

export function resolveChapterId(chapterId: Id): string | undefined {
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
  subjectId: Id;
  chapterId: Id;
  loading?: boolean;
  onSubjectChange: (nextSubjectId: Id) => void;
  onChapterChange: (nextChapterId: Id) => void;
}) {
  const totalChapterQuestions = chapters.reduce((sum, chapter) => sum + chapter.questionCount, 0);
  const allChaptersActive = chapterId === ALL_CHAPTERS;
  const [open, setOpen] = useState(!subjectId || !chapterId);
  const subjectName = subjects.find((subject) => subject.id === subjectId)?.name;
  let chapterStatusText = 'Required';
  if (!subjectId) {
    chapterStatusText = 'Pick a subject first';
  } else if (chapterId) {
    chapterStatusText = 'Selected';
  }
  const chapterName =
    chapterId === ALL_CHAPTERS
      ? 'All chapters'
      : chapters.find((chapter) => chapter.id === chapterId)?.title;
  let summary = 'Choose a subject and chapter';
  if (subjectName) {
    const chapterSuffix = chapterName ? ` · ${chapterName}` : ' · Choose a chapter';
    summary = `${subjectName}${chapterSuffix}`;
  }

  function handleChapterPick(nextChapterId: Id) {
    onChapterChange(nextChapterId);
  }

  return (
    <section className="surface min-w-0 overflow-hidden shadow-card">
      <div className="card-head">
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary">
            <BookOpen className="size-4" aria-hidden />
          </span>
          <div className="min-w-0">
            <h2 className="t-panel truncate">Subject and chapter</h2>
            <p className="t-meta mt-0.5 truncate text-muted-foreground" title={summary}>
              {summary}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="t-meta hidden text-muted-foreground sm:inline">
            {subjectId && chapterId ? 'Selected' : 'Required'}
          </span>
          <Button
            variant="outline"
            size="xs"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
          >
            {open ? 'Hide' : 'Change'}
            <ChevronDown
              className={cn(
                'transition-transform duration-200 ease-out motion-reduce:transition-none',
                open && 'rotate-180',
              )}
              aria-hidden
            />
          </Button>
        </div>
      </div>

      <div
        aria-hidden={!open}
        className={cn(
          'grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none',
          open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="card-body">
            <div className="space-y-5">
              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="t-label flex items-center gap-1.5">
                    <BookOpen className="size-3.5" aria-hidden />
                    Subject
                  </span>
                  <span className="t-meta text-muted-foreground">
                    {subjectId ? 'Selected' : 'Required'}
                  </span>
                </div>
                {loading && subjects.length === 0 ? (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {[0, 1, 2].map((key) => (
                      <div key={key} className="h-12 animate-pulse rounded-xl bg-muted" />
                    ))}
                  </div>
                ) : subjects.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border bg-surface-muted px-4 py-3 text-center">
                    <p className="t-meta text-muted-foreground">
                      No subjects available for your class.
                    </p>
                  </div>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {subjects.map((subject) => {
                      const active = subjectId === subject.id;
                      return (
                        <button
                          key={subject.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => onSubjectChange(active ? '' : subject.id)}
                          className={cn(
                            focusRing,
                            'flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-start transition-colors',
                            active
                              ? 'border-primary bg-primary-soft text-primary'
                              : 'border-border bg-surface hover:bg-muted',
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
                              'grid size-4 shrink-0 place-items-center rounded-full border',
                              active
                                ? 'border-primary bg-primary text-primary-foreground'
                                : 'border-input',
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
                  <span className="t-meta text-muted-foreground">{chapterStatusText}</span>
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
                    <p className="t-meta text-muted-foreground">
                      No chapters found for this subject.
                    </p>
                  </div>
                ) : (
                  <div className="grid max-h-80 min-w-0 gap-2 overflow-y-auto pe-1 sm:grid-cols-2">
                    <button
                      type="button"
                      aria-pressed={allChaptersActive}
                      onClick={() => handleChapterPick(allChaptersActive ? '' : ALL_CHAPTERS)}
                      className={cn(
                        focusRing,
                        'flex min-h-11 cursor-pointer items-center justify-between gap-2.5 rounded-xl border px-3.5 py-2 text-start transition-colors',
                        allChaptersActive
                          ? 'border-primary bg-primary-soft text-primary'
                          : 'border-border bg-surface hover:bg-muted',
                      )}
                    >
                      <span className="min-w-0 flex-1 break-words text-fluid-sm font-medium leading-snug">
                        All chapters
                      </span>
                      <span
                        className={cn(
                          't-meta shrink-0 tabular-nums',
                          allChaptersActive ? 'text-primary' : 'text-muted-foreground',
                        )}
                      >
                        {totalChapterQuestions} Qs
                      </span>
                      <span
                        aria-hidden="true"
                        className={cn(
                          'grid size-4 shrink-0 place-items-center rounded-full border',
                          allChaptersActive
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-input',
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
                          onClick={() => handleChapterPick(active ? '' : chapter.id)}
                          className={cn(
                            focusRing,
                            'flex min-h-11 cursor-pointer items-center justify-between gap-2.5 rounded-xl border px-3.5 py-2 text-start transition-colors',
                            active
                              ? 'border-primary bg-primary-soft text-primary'
                              : 'border-border bg-surface hover:bg-muted',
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
                              't-meta shrink-0 tabular-nums',
                              active ? 'text-primary' : 'text-muted-foreground',
                            )}
                          >
                            {chapter.questionCount} Qs
                          </span>
                          <span
                            aria-hidden="true"
                            className={cn(
                              'grid size-4 shrink-0 place-items-center rounded-full border',
                              active
                                ? 'border-primary bg-primary text-primary-foreground'
                                : 'border-input',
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
          </div>
        </div>
      </div>
    </section>
  );
}
