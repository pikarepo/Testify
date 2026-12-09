'use client';

import { useCatalogQuestions } from 'app-frontend';
import type { CatalogQuestion } from 'app-shared';
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Layers3,
  RotateCcw,
  SlidersHorizontal,
  Target,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { SearchInput } from '@/components/ui/input';
import { focusRing } from '@/components/workspace/primitives';
import { useStudentBlueprint } from '@/lib/student/hooks';
import { QUESTION_KIND_FILTERS, QUESTION_KIND_LABELS, type QuestionKindFilter } from '@/lib/topics';
import { cn } from '@/lib/utils';
import { scopeHref, useWorkspaceScope } from './scope';
import { resolveChapterId, SubjectChapterPicker } from './subject-chapter-picker';
import { AccessGate, Empty, FilterChip, Panel, WorkspacePage } from './ui';

const DIFFICULTIES = [
  { value: 'mixed', label: 'Mixed' },
  { value: 'easy', label: 'Easy' },
  { value: 'moderate', label: 'Moderate' },
  { value: 'difficult', label: 'Difficult' },
] as const;

const PAGE_SIZE = 12;

export function QuestionsPage() {
  const { access, subjects, loadingSubjects, currentMidtermId, needsClass } = useWorkspaceScope();
  const [subjectId, setSubjectId] = useState('');
  const [chapterId, setChapterId] = useState('');
  const [query, setQuery] = useState('');
  const [kinds, setKinds] = useState<QuestionKindFilter[]>([]);
  const [difficulty, setDifficulty] = useState<string>('mixed');
  const [offset, setOffset] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);

  const resolvedChapterId = resolveChapterId(chapterId);
  const hasScope = Boolean(subjectId && chapterId);
  const { data: blueprint, isLoading: loadingBlueprint } = useStudentBlueprint({
    subjectId: subjectId || undefined,
    midtermId: currentMidtermId || undefined,
  });
  const chapters = blueprint?.chapters ?? [];

  const { data, isLoading, isError, refetch } = useCatalogQuestions({
    subjectId: hasScope ? subjectId : undefined,
    chapterId: hasScope ? resolvedChapterId : undefined,
    questionKinds: kinds.length ? kinds : undefined,
    difficultyMode: difficulty as 'mixed' | 'easy' | 'moderate' | 'difficult',
    limit: PAGE_SIZE,
    offset,
    includeTotal: true,
  });

  if (access.loading) {
    return (
      <WorkspacePage
        icon={BookOpen}
        title="Loading workspace"
        description="Checking your class access…"
      >
        <div className="space-y-3">
          <div className="h-24 animate-pulse rounded-2xl bg-muted" />
          <div className="h-40 animate-pulse rounded-2xl bg-muted" />
        </div>
      </WorkspacePage>
    );
  }

  if (needsClass) {
    return (
      <AccessGate
        title="Class access required"
        description="Verify your class enrollment code to browse your class question bank."
        action="class"
      />
    );
  }

  const payload = data as
    | { items: CatalogQuestion[]; total: number }
    | CatalogQuestion[]
    | undefined;
  const items = Array.isArray(payload) ? payload : (payload?.items ?? []);
  const total = Array.isArray(payload) ? payload.length : (payload?.total ?? items.length);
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

  const hasFilters = Boolean(query.trim() || kinds.length > 0 || difficulty !== 'mixed');

  function resetFilters() {
    setQuery('');
    setKinds([]);
    setDifficulty('mixed');
    setOffset(0);
  }

  return (
    <WorkspacePage
      icon={BookOpen}
      title="Question bank"
      description="Search every question your class can be asked, grouped by chapter."
      meta={
        <>
          <Badge variant="primary" size="sm">
            {total} questions
          </Badge>
          <span>{chapters.length} chapters</span>
        </>
      }
      actions={
        <Link
          href={scopeHref('/practice', {
            subjectIds: subjectId ? [subjectId] : undefined,
            midtermId: currentMidtermId,
          })}
          className={cn(buttonVariants({ size: 'sm' }), 'min-h-10 sm:min-h-8.5')}
        >
          <Target aria-hidden /> Practise this subject
        </Link>
      }
    >
      <SubjectChapterPicker
        subjects={subjects}
        chapters={chapters}
        subjectId={subjectId}
        chapterId={chapterId}
        loading={loadingSubjects || loadingBlueprint}
        onSubjectChange={(nextSubjectId) => {
          setSubjectId(nextSubjectId);
          setChapterId('');
          setOffset(0);
          setOpenId(null);
        }}
        onChapterChange={(nextChapterId) => {
          setChapterId(nextChapterId);
          setOffset(0);
          setOpenId(null);
        }}
      />

      <Panel
        title="Filters"
        description="Search and narrow by answer format or difficulty."
        actions={
          hasFilters ? (
            <Button variant="ghost" size="xs" onClick={resetFilters}>
              <RotateCcw aria-hidden /> Reset
            </Button>
          ) : undefined
        }
      >
        <div className="flex min-w-0 flex-col gap-3.5">
          <div className="min-w-0">
            <label htmlFor="question-bank-search" className="t-label mb-1.5 block">
              Search
            </label>
            <SearchInput
              id="question-bank-search"
              value={query}
              onValueChange={setQuery}
              placeholder="Search prompt or concept..."
            />
          </div>

          <details className="group min-w-0 rounded-lg border border-border bg-surface-muted/30">
            <summary className="t-meta flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5 text-muted-foreground [&::-webkit-details-marker]:hidden">
              <span className="flex items-center gap-1.5">
                <SlidersHorizontal className="size-3.5 shrink-0" aria-hidden />
                Format &amp; difficulty
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <span>
                  {kinds.length + (difficulty !== 'mixed' ? 1 : 0) > 0
                    ? `${kinds.length + (difficulty !== 'mixed' ? 1 : 0)} active`
                    : 'Any'}
                </span>
                <ChevronDown
                  className="size-3.5 transition-transform group-open:rotate-180"
                  aria-hidden
                />
              </span>
            </summary>
            <div className="flex min-w-0 flex-wrap items-center gap-2 border-t border-border px-3 py-2.5">
              <span className="t-label me-0.5">Format</span>
              {QUESTION_KIND_FILTERS.map((kind) => (
                <FilterChip
                  key={kind}
                  active={kinds.includes(kind)}
                  onClick={() => toggleKind(kind)}
                >
                  {QUESTION_KIND_LABELS[kind]}
                </FilterChip>
              ))}
              <span className="mx-1 hidden h-4 w-px bg-border sm:inline-block" aria-hidden />
              <span className="t-label me-0.5">Difficulty</span>
              {DIFFICULTIES.map((option) => (
                <FilterChip
                  key={option.value}
                  active={difficulty === option.value}
                  onClick={() => {
                    setDifficulty(option.value);
                    setOffset(0);
                  }}
                >
                  {option.label}
                </FilterChip>
              ))}
            </div>
          </details>
        </div>
      </Panel>

      <Panel
        title="Questions"
        description="Open a question to reveal its options and reference answer."
        count={total}
        flush
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="t-meta tabular-nums text-muted-foreground">
              Page {page} of {pages}
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                variant="outline"
                size="xs"
                disabled={offset === 0}
                onClick={() => setOffset((value) => Math.max(0, value - PAGE_SIZE))}
              >
                <ChevronLeft className="rtl:rotate-180" aria-hidden /> Previous
              </Button>
              <Button
                variant="outline"
                size="xs"
                disabled={page >= pages}
                onClick={() => setOffset((value) => value + PAGE_SIZE)}
              >
                Next <ChevronRight className="rtl:rotate-180" aria-hidden />
              </Button>
            </div>
          </div>
        }
      >
        {!hasScope ? (
          <div className="card-body">
            <Empty
              icon={BookOpen}
              title="Select a subject and chapter first"
              description="Choose a subject and chapter above to browse its questions."
            />
          </div>
        ) : isLoading ? (
          <div className="card-body space-y-2.5">
            {[0, 1, 2, 3].map((key) => (
              <div key={key} className="h-16 animate-pulse rounded-xl bg-muted" />
            ))}
          </div>
        ) : isError ? (
          <div className="card-body">
            <Empty
              icon={BookOpen}
              title="Could not load questions."
              action={
                <Button variant="outline" size="sm" onClick={() => void refetch()}>
                  Try again
                </Button>
              }
            />
          </div>
        ) : visible.length === 0 ? (
          <div className="card-body">
            <Empty
              icon={BookOpen}
              title={
                needle
                  ? 'No questions match that search on this page.'
                  : 'No questions in this scope yet.'
              }
              description="Try another chapter, format or difficulty."
              action={
                hasFilters ? (
                  <Button variant="outline" size="sm" onClick={resetFilters}>
                    Reset filters
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {visible.map((question) => {
              const open = openId === question.id;
              return (
                <li
                  key={question.id}
                  className={cn(
                    'list-row transition-colors',
                    open ? 'bg-surface-muted/45' : 'hover:bg-muted/30',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setOpenId(open ? null : question.id)}
                    aria-expanded={open}
                    className={cn(
                      focusRing,
                      'block w-full min-w-0 cursor-pointer rounded-lg text-start',
                    )}
                  >
                    <div className="flex min-w-0 items-start justify-between gap-3">
                      <p
                        dir="auto"
                        className="t-body min-w-0 flex-1 break-words text-pretty font-medium"
                        title={question.prompt}
                      >
                        {question.prompt}
                      </p>
                      <span
                        className={cn(
                          'mt-0.5 grid size-6 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors',
                          open && 'bg-primary-soft text-primary',
                        )}
                      >
                        <ChevronRight
                          className={cn(
                            'size-4 transition-transform duration-150 rtl:rotate-180',
                            open && 'rotate-90 rtl:rotate-90',
                          )}
                          aria-hidden
                        />
                      </span>
                    </div>
                    <div className="mt-2 flex min-w-0 flex-wrap items-center gap-1.5">
                      <Badge variant="muted" size="sm">
                        {
                          QUESTION_KIND_LABELS[
                            question.questionKind === 'short_answer' ||
                            question.questionKind === 'long_answer'
                              ? question.questionKind
                              : 'mcq'
                          ]
                        }
                      </Badge>
                      <Badge variant="outline" size="sm" className="capitalize">
                        {question.difficulty}
                      </Badge>
                      {question.concept && (
                        <span
                          dir="auto"
                          className="t-meta min-w-0 truncate text-muted-foreground"
                          title={question.concept}
                        >
                          {question.concept}
                        </span>
                      )}
                    </div>
                  </button>

                  {open && (
                    <div className="mt-3 space-y-2 border-t border-border/70 pt-3">
                      {question.questionKind === 'mcq' ? (
                        <ol className="grid min-w-0 gap-2 sm:grid-cols-2">
                          {question.options.map((option, index) => {
                            const isCorrect = index === question.correctOption;
                            return (
                              <li
                                key={`${question.id}-${option}`}
                                className={cn(
                                  'flex min-w-0 items-start gap-2.5 rounded-xl border px-3 py-2 text-fluid-2xs transition-colors',
                                  isCorrect
                                    ? 'border-success/35 bg-success-soft text-success'
                                    : 'border-border bg-surface text-foreground',
                                )}
                              >
                                <span
                                  className={cn(
                                    'mt-0.5 grid size-5 shrink-0 place-items-center rounded-lg text-[11px] font-semibold tabular-nums',
                                    isCorrect
                                      ? 'bg-success text-white'
                                      : 'bg-muted text-muted-foreground',
                                  )}
                                >
                                  {isCorrect ? (
                                    <Check className="size-3" aria-hidden />
                                  ) : (
                                    String.fromCharCode(65 + index)
                                  )}
                                </span>
                                <span
                                  dir="auto"
                                  className="min-w-0 flex-1 break-words leading-relaxed"
                                >
                                  {option}
                                </span>
                              </li>
                            );
                          })}
                        </ol>
                      ) : (
                        <p
                          dir="auto"
                          className="t-meta whitespace-pre-wrap break-words rounded-xl border border-border bg-surface px-3 py-2.5"
                        >
                          <span className="font-semibold text-foreground">Reference answer: </span>
                          {question.expectedAnswer || 'No reference answer supplied.'}
                        </p>
                      )}
                      {question.answerHint && (
                        <p
                          dir="auto"
                          className="t-meta flex items-start gap-1.5 text-muted-foreground"
                        >
                          <Layers3 className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                          <span>Hint: {question.answerHint}</span>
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
