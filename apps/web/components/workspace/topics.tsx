"use client";

import { useQuizBlueprint } from "app-frontend";
import { ArrowRight, BookOpen, Layers3, Search, Target } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { buttonVariants } from "@/components/ui/button";
import { useSignedIn } from "@/lib/use-auth-view";
import { cn } from "@/lib/utils";
import { AccessGate, Empty, Panel, WorkspacePage } from "./ui";
import { scopeHref, useWorkspaceScope } from "./scope";

export function TopicsPage() {
  const signedIn = useSignedIn();
  const {
    subjects,
    loadingSubjects,
    currentMidtermId,
    currentMidtermName,
    needsClass,
  } = useWorkspaceScope();
  const [selected, setSelected] = useState<string[]>([]);
  const [chapterId, setChapterId] = useState("");
  const [query, setQuery] = useState("");

  const previewId = selected[0] ?? subjects[0]?.id ?? "";
  const { data: blueprint, isLoading, isError, refetch } = useQuizBlueprint({
    subjectId: previewId || undefined,
    chapterId: chapterId || undefined,
    midtermId: currentMidtermId || undefined,
  });

  if (!signedIn) {
    return (
      <AccessGate
        title="Sign in to browse topics"
        description="Chapters and question counts for your class are available after sign-in."
        action="signin"
      />
    );
  }

  if (needsClass) {
    return (
      <AccessGate
        title="Class assignment required"
        description="Topics follow your class subjects. Ask an administrator to assign it."
        action="class"
      />
    );
  }

  const categories = blueprint?.categories ?? [];
  const chapters = blueprint?.chapters ?? [];
  const needle = query.trim().toLowerCase();
  const visibleCategories = categories.filter(
    (category) =>
      !needle ||
      category.name.toLowerCase().includes(needle) ||
      category.description.toLowerCase().includes(needle),
  );
  const scope = scopeHref("/practice", {
    subjectIds: selected.length ? selected : undefined,
    midtermId: currentMidtermId,
  });
  const totalQuestions = categories.reduce((sum, category) => sum + category.questionCount, 0);

  function toggleSubject(id: string) {
    setSelected((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  }

  return (
    <WorkspacePage
      icon={Layers3}
      title="Topics"
      description="Browse the question bank by chapter and topic, then practise a single area."
      meta={
        <>
          <span className="rounded-full bg-primary-soft px-2.5 py-0.5 font-medium text-primary">
            {currentMidtermName}
          </span>
          <span>{totalQuestions} questions in view</span>
        </>
      }
      actions={
        <Link href={scope} className={cn(buttonVariants({ size: "sm" }), "h-9 min-h-11 sm:min-h-9 text-fluid-2xs")}>
          <Target aria-hidden /> Practise selection
        </Link>
      }
    >
      <Panel title="Subjects" description="Pick one or more to focus the blueprint." flush>
        <div className="flex min-w-0 flex-wrap gap-1.5 p-4">
          {loadingSubjects ? (
            [0, 1, 2].map((key) => (
              <span key={key} className="h-7 w-24 animate-pulse rounded-full bg-muted" />
            ))
          ) : subjects.length === 0 ? (
            <p className="t-body text-muted-foreground">No subjects assigned to your class yet.</p>
          ) : (
            <>
              {subjects.map((subject) => (
                <button
                  key={subject.id}
                  type="button"
                  aria-pressed={selected.includes(subject.id)}
                  onClick={() => {
                    toggleSubject(subject.id);
                    setChapterId("");
                  }}
                  className={cn(
                    "inline-flex min-h-9 sm:min-h-7 max-w-full items-center rounded-full border px-2.5 py-0.5 text-fluid-2xs font-medium transition-colors",
                    (selected.length ? selected.includes(subject.id) : subject.id === previewId)
                      ? "border-primary/30 bg-primary-soft text-primary"
                      : "border-border bg-surface text-muted-foreground hover:text-foreground",
                  )}
                >
                  <span className="min-w-0 truncate">{subject.name}</span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => setSelected([])}
                className="inline-flex min-h-9 sm:min-h-7 items-center rounded-full border border-dashed border-border px-2.5 text-fluid-2xs text-muted-foreground transition-colors hover:text-foreground"
              >
                All subjects
              </button>
            </>
          )}
        </div>
      </Panel>

      <div className="grid min-w-0 items-start gap-3.5 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
        <Panel title="Chapters" description="Filter topics by chapter." count={chapters.length} flush>
          {isLoading ? (
            <div className="card-body space-y-2">
              {[0, 1, 2].map((key) => (
                <div key={key} className="h-9 animate-pulse rounded-lg bg-muted" />
              ))}
            </div>
          ) : chapters.length === 0 ? (
            <div className="card-body">
              <Empty icon={Layers3} title="No chapters in this scope." />
            </div>
          ) : (
            <ul className="max-h-[26rem] divide-y divide-border overflow-y-auto">
              <li>
                <button
                  type="button"
                  onClick={() => setChapterId("")}
                  aria-pressed={chapterId === ""}
                  className={cn(
                    "flex w-full items-center justify-between gap-2 px-4 py-2 text-left text-fluid-2xs transition-colors hover:bg-muted/50",
                    chapterId === "" && "bg-primary-soft/50 font-medium text-primary",
                  )}
                >
                  <span>All chapters</span>
                  <span className="tabular-nums text-muted-foreground">{totalQuestions}</span>
                </button>
              </li>
              {chapters.map((chapter) => (
                <li key={chapter.id}>
                  <button
                    type="button"
                    onClick={() => setChapterId(chapter.id)}
                    aria-pressed={chapterId === chapter.id}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 px-4 py-2 text-left text-fluid-2xs transition-colors hover:bg-muted/50",
                      chapterId === chapter.id && "bg-primary-soft/50 font-medium text-primary",
                    )}
                  >
                    <span className="min-w-0 truncate" title={chapter.title}>
                      {chapter.title}
                    </span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      {chapter.questionCount}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel
          title={blueprint?.subject || "Topics"}
          description="Each topic links straight into a focused practice set."
          count={visibleCategories.length}
          flush
          actions={
            <label className="relative block w-40 sm:w-52">
              <span className="sr-only">Search topics</span>
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search topics"
                className="h-8 w-full rounded-lg border border-border bg-surface pl-8 pr-2.5 text-fluid-2xs outline-none focus:border-primary/50"
              />
            </label>
          }
        >
          {isLoading ? (
            <div className="card-body space-y-2">
              {[0, 1, 2, 3].map((key) => (
                <div key={key} className="h-12 animate-pulse rounded-lg bg-muted" />
              ))}
            </div>
          ) : isError ? (
            <div className="card-body">
              <Empty
                icon={BookOpen}
                title="Could not load this blueprint."
                action={
                  <button
                    type="button"
                    onClick={() => void refetch()}
                    className="rounded-lg border border-border px-3 py-1.5 text-fluid-2xs font-medium text-primary"
                  >
                    Try again
                  </button>
                }
              />
            </div>
          ) : visibleCategories.length === 0 ? (
            <div className="card-body">
              <Empty
                icon={BookOpen}
                title={needle ? "No topics match that search." : "No topics in this scope yet."}
              />
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {visibleCategories.map((category) => (
                <li
                  key={category.id}
                  className="flex min-w-0 items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-muted/40"
                >
                  <div className="min-w-0 flex-1">
                    <p className="t-body truncate font-medium" title={category.name}>
                      {category.name}
                    </p>
                    <p className="t-meta truncate text-muted-foreground">
                      {category.questionCount} questions · {Math.round(category.weightPercent)}% weight
                      {category.description ? ` · ${category.description}` : ""}
                    </p>
                  </div>
                  <Link
                    href={
                      scopeHref("/practice", {
                        subjectIds: selected.length ? selected : previewId ? [previewId] : undefined,
                        midtermId: currentMidtermId,
                      }) + `&topic=${encodeURIComponent(category.id)}`
                    }
                    aria-label={`Practise ${category.name}`}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border px-2 py-1 text-fluid-2xs font-medium text-primary transition-colors hover:border-primary/40 hover:bg-primary-soft"
                  >
                    Practise <ArrowRight className="size-3" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </WorkspacePage>
  );
}
