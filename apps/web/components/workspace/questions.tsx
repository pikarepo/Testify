"use client";

import { useCatalogQuestions, useQuizBlueprint } from "app-frontend";
import type { CatalogQuestion } from "app-shared";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Layers3,
  Search,
  SlidersHorizontal,
  Target,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { buttonVariants } from "@/components/ui/button";
import { QUESTION_KIND_LABELS, QUESTION_KIND_FILTERS, type QuestionKindFilter } from "@/lib/topics";
import { useSignedIn } from "@/lib/use-auth-view";
import { cn } from "@/lib/utils";
import { AccessGate, Empty, Panel, WorkspacePage } from "./ui";
import { scopeHref, useWorkspaceScope } from "./scope";

const DIFFICULTIES = [
  { value: "mixed", label: "Mixed" },
  { value: "easy", label: "Easy" },
  { value: "moderate", label: "Moderate" },
  { value: "difficult", label: "Difficult" },
] as const;

const PAGE_SIZE = 12;

export function QuestionsPage() {
  const signedIn = useSignedIn();
  const { subjects, loadingSubjects, currentMidtermId, needsClass } = useWorkspaceScope();
  const [subjectId, setSubjectId] = useState("");
  const [chapterId, setChapterId] = useState("");
  const [query, setQuery] = useState("");
  const [kinds, setKinds] = useState<QuestionKindFilter[]>([]);
  const [difficulty, setDifficulty] = useState<string>("mixed");
  const [offset, setOffset] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);

  const selectedSubjectId = subjectId || subjects[0]?.id || "";
  const { data: blueprint } = useQuizBlueprint({
    subjectId: selectedSubjectId || undefined,
    midtermId: currentMidtermId || undefined,
  });
  const chapters = blueprint?.chapters ?? [];

  const { data, isLoading, isError, refetch } = useCatalogQuestions({
    subjectId: selectedSubjectId || undefined,
    chapterId: chapterId || undefined,
    questionKinds: kinds.length ? kinds : undefined,
    difficultyMode: difficulty as "mixed" | "easy" | "moderate" | "difficult",
    limit: PAGE_SIZE,
    offset,
    includeTotal: true,
  });

  if (!signedIn) {
    return (
      <AccessGate
        title="Sign in to browse the question bank"
        description="Every question in your class bank is available after sign-in."
        action="signin"
      />
    );
  }

  if (needsClass) {
    return (
      <AccessGate
        title="Class assignment required"
        description="The question bank follows your class subjects. Ask an administrator to assign it."
        action="class"
      />
    );
  }

  const payload = data as { items: CatalogQuestion[]; total: number } | CatalogQuestion[] | undefined;
  const items = Array.isArray(payload) ? payload : payload?.items ?? [];
  const total = Array.isArray(payload) ? payload.length : payload?.total ?? items.length;
  const needle = query.trim().toLowerCase();
  const visible = needle
    ? items.filter(
        (question) =>
          question.prompt.toLowerCase().includes(needle) ||
          question.concept.toLowerCase().includes(needle),
      )
    : items;
  const page = Math.floor(offset / PAGE_SIZE) + 1;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  function toggleKind(kind: QuestionKindFilter) {
    setOffset(0);
    setKinds((current) =>
      current.includes(kind) ? current.filter((item) => item !== kind) : [...current, kind],
    );
  }

  return (
    <WorkspacePage
      icon={BookOpen}
      title="Question bank"
      description="Search every question your class can be asked, grouped by chapter."
      meta={
        <>
          <span className="rounded-full bg-primary-soft px-2.5 py-0.5 font-medium text-primary">
            {total} questions
          </span>
          <span>{chapters.length} chapters</span>
        </>
      }
      actions={
        <Link
          href={scopeHref("/practice", {
            subjectIds: selectedSubjectId ? [selectedSubjectId] : undefined,
            midtermId: currentMidtermId,
          })}
          className={cn(buttonVariants({ size: "sm" }), "h-9 min-h-11 sm:min-h-9 text-fluid-2xs")}
        >
          <Target aria-hidden /> Practise this subject
        </Link>
      }
    >
      <Panel title="Filters" description="Narrow by chapter, answer format and difficulty.">
        <div className="flex min-w-0 flex-col gap-3">
          <div className="grid min-w-0 gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.4fr)]">
            <label className="min-w-0">
              <span className="t-label mb-1 block">Subject</span>
              <select
                value={selectedSubjectId}
                onChange={(event) => {
                  setSubjectId(event.target.value);
                  setChapterId("");
                  setOffset(0);
                  setOpenId(null);
                }}
                className="h-9 w-full min-w-0 truncate rounded-lg border border-border bg-surface px-2.5 text-fluid-2xs"
              >
                {loadingSubjects && <option>Loading…</option>}
                {subjects.map((subject) => (
                  <option key={subject.id} value={subject.id}>
                    {subject.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="min-w-0">
              <span className="t-label mb-1 block">Chapter</span>
              <select
                value={chapterId}
                onChange={(event) => {
                  setChapterId(event.target.value);
                  setOffset(0);
                }}
                className="h-9 w-full min-w-0 truncate rounded-lg border border-border bg-surface px-2.5 text-fluid-2xs"
              >
                <option value="">All chapters</option>
                {chapters.map((chapter) => (
                  <option key={chapter.id} value={chapter.id}>
                    {chapter.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="relative min-w-0 sm:col-span-2 lg:col-span-1">
              <span className="t-label mb-1 block">Search</span>
              <Search
                className="pointer-events-none absolute bottom-2.5 left-2.5 size-3.5 text-muted-foreground"
                aria-hidden
              />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Prompt or concept"
                className="h-9 w-full rounded-lg border border-border bg-surface pl-8 pr-2.5 text-fluid-2xs"
              />
            </label>
          </div>

          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <span className="t-label mr-1 flex items-center gap-1">
              <SlidersHorizontal className="size-3" aria-hidden /> Format
            </span>
            {QUESTION_KIND_FILTERS.map((kind) => (
              <button
                key={kind}
                type="button"
                aria-pressed={kinds.includes(kind)}
                onClick={() => toggleKind(kind)}
                className={cn(
                  "inline-flex min-h-9 sm:min-h-7 items-center rounded-full border px-2 py-0.5 text-fluid-2xs font-medium transition-colors",
                  kinds.includes(kind)
                    ? "border-primary/30 bg-primary-soft text-primary"
                    : "border-border bg-surface text-muted-foreground hover:text-foreground",
                )}
              >
                {QUESTION_KIND_LABELS[kind]}
              </button>
            ))}
            <span className="mx-1 h-4 w-px bg-border" aria-hidden />
            <label className="flex items-center gap-1.5">
              <span className="t-label">Difficulty</span>
              <select
                value={difficulty}
                onChange={(event) => {
                  setDifficulty(event.target.value);
                  setOffset(0);
                }}
                className="h-7 rounded-md border border-border bg-surface px-1.5 text-fluid-2xs"
              >
                {DIFFICULTIES.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </Panel>

      <Panel
        title="Questions"
        description="Open a question to reveal its options and reference answer."
        count={total}
        flush
        footer={
          <div className="flex items-center justify-between gap-2">
            <p className="t-meta text-muted-foreground">
              Page {page} of {pages}
            </p>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={offset === 0}
                onClick={() => setOffset((value) => Math.max(0, value - PAGE_SIZE))}
                className="inline-flex h-7 items-center gap-1 rounded-md border border-border px-2 text-fluid-2xs disabled:opacity-40"
              >
                <ChevronLeft className="size-3" aria-hidden /> Previous
              </button>
              <button
                type="button"
                disabled={page >= pages}
                onClick={() => setOffset((value) => value + PAGE_SIZE)}
                className="inline-flex h-7 items-center gap-1 rounded-md border border-border px-2 text-fluid-2xs disabled:opacity-40"
              >
                Next <ChevronRight className="size-3" aria-hidden />
              </button>
            </div>
          </div>
        }
      >
        {isLoading ? (
          <div className="card-body space-y-2">
            {[0, 1, 2, 3].map((key) => (
              <div key={key} className="h-14 animate-pulse rounded-lg bg-muted" />
            ))}
          </div>
        ) : isError ? (
          <div className="card-body">
            <Empty
              icon={BookOpen}
              title="Could not load questions."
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
        ) : visible.length === 0 ? (
          <div className="card-body">
            <Empty
              icon={BookOpen}
              title={needle ? "No questions match that search on this page." : "No questions in this scope yet."}
              description="Try another chapter, format or difficulty."
            />
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {visible.map((question) => {
              const open = openId === question.id;
              return (
                <li key={question.id} className="list-row">
                  <button
                    type="button"
                    onClick={() => setOpenId(open ? null : question.id)}
                    aria-expanded={open}
                    className="block w-full min-w-0 text-left"
                  >
                    <div className="flex min-w-0 items-start justify-between gap-3">
                      <p className="t-body min-w-0 flex-1 text-pretty font-medium" title={question.prompt}>
                        {question.prompt}
                      </p>
                      <ChevronRight
                        className={cn(
                          "mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform",
                          open && "rotate-90",
                        )}
                        aria-hidden
                      />
                    </div>
                    <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-1.5 text-fluid-2xs">
                      <span className="rounded-full bg-muted px-2 py-0.5 font-medium text-muted-foreground">
                        {QUESTION_KIND_LABELS[
                          question.questionKind === "short_answer" || question.questionKind === "long_answer"
                            ? question.questionKind
                            : "mcq"
                        ]}
                      </span>
                      <span className="rounded-full bg-muted px-2 py-0.5 capitalize text-muted-foreground">
                        {question.difficulty}
                      </span>
                      <span className="min-w-0 truncate text-muted-foreground" title={question.concept}>
                        {question.concept}
                      </span>
                    </div>
                  </button>

                  {open && (
                    <div className="mt-2 space-y-1.5">
                      {question.questionKind === "mcq" ? (
                        <ol className="grid min-w-0 gap-1.5 sm:grid-cols-2">
                          {question.options.map((option, index) => (
                            <li
                              key={index}
                              className={cn(
                                "flex min-w-0 items-start gap-2 rounded-lg border px-2.5 py-1.5 text-fluid-2xs",
                                index === question.correctOption
                                  ? "border-success/30 bg-success-soft text-success"
                                  : "border-border bg-surface",
                              )}
                            >
                              <span className="shrink-0 font-semibold tabular-nums">
                                {String.fromCharCode(65 + index)}
                              </span>
                              <span dir="auto" className="min-w-0 break-words">{option}</span>
                            </li>
                          ))}
                        </ol>
                      ) : (
                        <p className="t-meta whitespace-pre-wrap break-words rounded-lg border border-border bg-surface-muted px-2.5 py-2">
                          <span className="font-semibold text-foreground">Reference answer: </span>
                          {question.expectedAnswer || "No reference answer supplied."}
                        </p>
                      )}
                      {question.answerHint && (
                        <p className="t-meta flex gap-1 text-muted-foreground">
                          <Layers3 className="mt-0.5 size-3 shrink-0" aria-hidden />
                          Hint: {question.answerHint}
                        </p>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </WorkspacePage>
  );
}
