'use client';

import { ArrowRight, BookOpen, Layers3, Target } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { SearchInput } from '@/components/ui/input';
import { useStudentBlueprint } from '@/lib/student/hooks';
import { cn } from '@/lib/utils';
import { scopeHref, useWorkspaceScope } from './scope';
import { resolveChapterId, SubjectChapterPicker } from './subject-chapter-picker';
import { AccessGate, Empty, Panel, WorkspacePage } from './ui';

export function TopicsPage() {
  const { access, subjects, loadingSubjects, currentMidtermId, currentMidtermName, needsClass } =
    useWorkspaceScope();
  const [subjectId, setSubjectId] = useState('');
  const [chapterId, setChapterId] = useState('');
  const [query, setQuery] = useState('');

  const hasScope = Boolean(subjectId && chapterId);
  const resolvedChapterId = resolveChapterId(chapterId);
  const {
    data: blueprint,
    isLoading,
    isError,
    refetch,
  } = useStudentBlueprint({
    subjectId: subjectId || undefined,
    chapterId: resolvedChapterId,
    midtermId: currentMidtermId || undefined,
  });

  if (access.loading) {
    return (
      <WorkspacePage
        icon={Layers3}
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
        description="Verify your class enrollment code to browse the topics in your class."
        action="class"
      />
    );
  }

  const categories = hasScope ? (blueprint?.categories ?? []) : [];
  const chapters = blueprint?.chapters ?? [];
  const needle = query.trim().toLowerCase();
  const visibleCategories = categories.filter(
    (category) =>
      !needle ||
      category.name.toLowerCase().includes(needle) ||
      category.description.toLowerCase().includes(needle),
  );
  const scope =
    scopeHref('/practice', {
      subjectIds: subjectId ? [subjectId] : undefined,
      midtermId: currentMidtermId,
    }) + (chapterId ? `&chapterId=${encodeURIComponent(chapterId)}` : '');
  const totalQuestions = categories.reduce((sum, category) => sum + category.questionCount, 0);

  return (
    <WorkspacePage
      icon={Layers3}
      title="Topics"
      description="Browse the question bank by chapter and topic, then practise a single area."
      meta={
        <>
          <Badge variant="primary" size="sm">
            {currentMidtermName}
          </Badge>
          <span>{totalQuestions} questions in view</span>
        </>
      }
      actions={
        <Link href={scope} className={cn(buttonVariants({ size: 'sm' }), 'min-h-10 sm:min-h-8.5')}>
          <Target aria-hidden /> Practise selection
        </Link>
      }
    >
      <SubjectChapterPicker
        subjects={subjects}
        chapters={chapters}
        subjectId={subjectId}
        chapterId={chapterId}
        loading={loadingSubjects || isLoading}
        onSubjectChange={(nextSubjectId) => {
          setSubjectId(nextSubjectId);
          setChapterId('');
        }}
        onChapterChange={setChapterId}
      />

      <Panel
        title={hasScope ? blueprint?.subject || 'Topics' : 'Topics'}
        description="Each topic links straight into a focused practice set."
        count={visibleCategories.length}
        flush
        actions={
          <SearchInput
            value={query}
            onValueChange={setQuery}
            placeholder="Search topics..."
            aria-label="Search topics"
            className="w-full min-w-0 sm:w-56"
          />
        }
      >
        {!hasScope ? (
          <div className="card-body">
            <Empty
              icon={Layers3}
              title="Select a subject and chapter first"
              description="Choose a subject and chapter above to browse its topics."
            />
          </div>
        ) : isLoading ? (
          <div className="card-body space-y-2.5">
            {[0, 1, 2, 3].map((key) => (
              <div key={key} className="h-14 animate-pulse rounded-xl bg-muted" />
            ))}
          </div>
        ) : isError ? (
          <div className="card-body">
            <Empty
              icon={BookOpen}
              title="Could not load this blueprint."
              action={
                <Button variant="outline" size="sm" onClick={() => void refetch()}>
                  Try again
                </Button>
              }
            />
          </div>
        ) : visibleCategories.length === 0 ? (
          <div className="card-body">
            <Empty
              icon={BookOpen}
              title={needle ? 'No topics match that search.' : 'No topics in this scope yet.'}
              action={
                needle ? (
                  <Button variant="outline" size="sm" onClick={() => setQuery('')}>
                    Clear search
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {visibleCategories.map((category) => (
              <li
                key={category.id}
                className="list-row flex min-w-0 items-center justify-between gap-3 transition-colors hover:bg-muted/35"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex min-w-0 items-center gap-2">
                    <p
                      dir="auto"
                      className="t-body min-w-0 truncate font-medium"
                      title={category.name}
                    >
                      {category.name}
                    </p>
                  </div>
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <Badge variant="muted" size="sm">
                      {category.questionCount} questions
                    </Badge>
                    <Badge variant="outline" size="sm">
                      {Math.round(category.weightPercent)}% weight
                    </Badge>
                    {category.description && (
                      <span dir="auto" className="t-meta min-w-0 truncate text-muted-foreground">
                        {category.description}
                      </span>
                    )}
                  </div>
                </div>
                <Link
                  href={`${scope}&topic=${encodeURIComponent(category.id)}`}
                  aria-label={`Practise ${category.name}`}
                  className={cn(buttonVariants({ variant: 'soft', size: 'xs' }), 'shrink-0')}
                >
                  Practise <ArrowRight className="rtl:rotate-180" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </WorkspacePage>
  );
}
