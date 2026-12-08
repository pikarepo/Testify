'use client';

import type { QuestionTypeFilter } from 'app-frontend';
import {
  ArrowRight,
  Check,
  Clock3,
  Inbox,
  Play,
  ShieldCheck,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { focusRing, StatusPill } from '@/components/workspace/primitives';
import { formatDate, formatDuration } from '@/lib/format';
import {
  useActiveAttempt,
  useStudentBlueprint,
} from '@/lib/student/hooks';
import { groupTopicsByChapter, QUESTION_KIND_LABELS, type QuestionKindFilter } from '@/lib/topics';
import { cn } from '@/lib/utils';
import { QuestionFilters } from './question-filters';
import { ALL_CHAPTERS, SubjectChapterPicker } from './subject-chapter-picker';
import { CollapsiblePanel, Empty, Panel, WorkspacePage } from './ui';

const LENGTHS = [10, 20, 30, 50, 100];

type Blueprint = NonNullable<ReturnType<typeof useStudentBlueprint>['data']>;
type ActiveAttempt = NonNullable<ReturnType<typeof useActiveAttempt>['data']>;

export function TestSetup({
  blueprint,
  loadingBlueprint,
  activeAttempt,
  loadingActive,
  currentMidtermName,
  assignmentId,
  subjectId,
  chapterId,
  topicIds,
  count,
  kinds,
  questionTypes,
  difficulty,
  error,
  startPending,
  abandonPending,
  onSubjectChange,
  onChapterChange,
  onTopicToggle,
  onSelectAllTopics,
  onCountChange,
  onKindsChange,
  onTypesChange,
  onDifficultyChange,
  onStart,
  onResume,
  onAbandon,
}: {
  blueprint: Blueprint | undefined;
  loadingBlueprint: boolean;
  activeAttempt: ActiveAttempt | null;
  loadingActive: boolean;
  currentMidtermName: string;
  assignmentId: string;
  subjectId: string;
  chapterId: string;
  topicIds: string[];
  count: number;
  kinds: QuestionKindFilter[];
  questionTypes: QuestionTypeFilter[];
  difficulty: 'mixed' | 'easy' | 'moderate' | 'difficult';
  error: string;
  startPending: boolean;
  abandonPending: boolean;
  onSubjectChange: (subjectId: string) => void;
  onChapterChange: (chapterId: string) => void;
  onTopicToggle: (topicId: string) => void;
  onSelectAllTopics: () => void;
  onCountChange: (count: number) => void;
  onKindsChange: (kinds: QuestionKindFilter[]) => void;
  onTypesChange: (types: QuestionTypeFilter[]) => void;
  onDifficultyChange: (difficulty: 'mixed' | 'easy' | 'moderate' | 'difficult') => void;
  onStart: () => void;
  onResume: () => void;
  onAbandon: () => void;
}) {
    const subjects = blueprint?.subjects ?? [];
    const chapters = blueprint?.chapters ?? [];
    const categories = blueprint?.categories ?? [];
    const hasScope = Boolean(assignmentId || (subjectId && chapterId));
    const subjectLabel = assignmentId
      ? 'From assignment'
      : (subjects.find((subject) => subject.id === subjectId)?.name ?? 'Not selected');
    const chapterLabel = assignmentId
      ? 'From assignment'
      : chapterId === ALL_CHAPTERS
        ? 'All chapters'
        : (chapters.find((chapter) => chapter.id === chapterId)?.title ?? 'Not selected');
    const answerFormat =
      kinds.length > 0 ? kinds.map((kind) => QUESTION_KIND_LABELS[kind]).join(', ') : 'All formats';
    const styleLabel = questionTypes.length ? questionTypes.join(', ') : 'All styles';

    return (
      <WorkspacePage
        icon={ShieldCheck}
        title="Graded test"
        description="Timed and saved as you go. Your score is recorded once you submit."
        meta={
          <StatusPill tone="warning">
            <Clock3 className="size-3 shrink-0" aria-hidden />
            <span className="truncate">Timed · autosaved</span>
          </StatusPill>
        }
      >
        {activeAttempt && !loadingActive && (
          <Panel
            title="Resume your attempt"
            description="An attempt is already in progress on this account."
            actions={<StatusPill tone="warning">In progress</StatusPill>}
          >
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
              <div className="t-meta min-w-0 space-y-0.5">
                <p className="font-medium text-foreground">
                  {activeAttempt.questionCount} questions · started{' '}
                  {formatDate(activeAttempt.startedAt)}
                </p>
                <p>Expires {formatDate(activeAttempt.expiresAt)}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  className={cn(focusRing)}
                  onClick={onResume}
                >
                  <Play aria-hidden /> Resume
                </Button>
                <Button
                  variant="outline"
                  className=""
                  disabled={abandonPending}
                  onClick={() =>
                    onAbandon()
                  }
                >
                  Discard
                </Button>
              </div>
            </div>
          </Panel>
        )}

        <div className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
          <div className="app-stack min-w-0">
            <Panel
              title="What this test covers"
              description="Scope comes from your current exam period."
            >
              <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                <div className="min-w-0 rounded-xl border border-border/60 bg-surface-muted p-3">
                  <p className="t-label">Exam period</p>
                  <p className="t-body mt-1 truncate font-semibold">{currentMidtermName}</p>
                </div>
                <div className="min-w-0 rounded-xl border border-border/60 bg-surface-muted p-3">
                  <p className="t-label">Subjects</p>
                  <p className="t-body mt-1 truncate font-semibold">
                    {subjects.length
                      ? subjects.map((subject) => subject.name).join(', ')
                      : 'All subjects in this midterm'}
                  </p>
                </div>
              </div>
              <p className="t-meta mt-3 text-muted-foreground">
                {blueprint?.chapters.length ?? 0} chapters · {blueprint?.totalQuestions ?? 0}{' '}
                questions available
              </p>
            </Panel>

            <Panel
              title="How many questions?"
              description="Pick how many questions this attempt contains."
            >
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {LENGTHS.map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={count === value}
                    onClick={() => onCountChange(value)}
                    className={cn(
                      focusRing,
                      'flex flex-col items-center justify-center gap-1 rounded-xl border px-3 py-3 transition-colors',
                      count === value
                        ? 'border-primary bg-primary-soft text-primary'
                        : 'border-border bg-surface hover:bg-muted',
                    )}
                  >
                    <span className="text-xl font-semibold leading-none tabular-nums">{value}</span>
                    <span className="t-meta leading-none opacity-70">
                      questions · {formatDuration(value * 60)}
                    </span>
                  </button>
                ))}
              </div>
            </Panel>

            {!assignmentId && (
              <SubjectChapterPicker
                subjects={subjects}
                chapters={chapters}
                subjectId={subjectId}
                chapterId={chapterId}
                loading={loadingBlueprint}
                onSubjectChange={(nextSubjectId) => {
                  onSubjectChange(nextSubjectId);
                }}
                onChapterChange={(nextChapterId) => {
                  onChapterChange(nextChapterId);
                }}
              />
            )}

            {!assignmentId && (
              <CollapsiblePanel
                title="Topic areas"
                description="Tick the topics you want, or keep the whole chapter."
              >
                {!hasScope ? (
                  <Empty
                    icon={Inbox}
                    title="Select a subject and chapter first"
                    description="Topics will appear here once you choose both a subject and a chapter."
                  />
                ) : loadingBlueprint ? (
                  <div className="space-y-2">
                    {[0, 1].map((key) => (
                      <div key={key} className="h-20 animate-pulse rounded-xl bg-muted" />
                    ))}
                  </div>
                ) : categories.length === 0 ? (
                  <Empty icon={Inbox} title="No topics in this scope." />
                ) : (
                  <div className="space-y-2.5">
                    <div className="flex flex-col gap-2 rounded-xl border border-border/60 bg-surface-muted p-2.5 sm:flex-row sm:items-center sm:justify-between">
                      <p className="t-meta text-muted-foreground">
                        {topicIds.length === 0
                          ? 'All topics are ticked for one mixed set. Tap a topic to focus on it.'
                          : `${topicIds.length} ${topicIds.length === 1 ? 'topic' : 'topics'} selected. Tap again to remove.`}
                      </p>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-pressed={topicIds.length === 0}
                        onClick={onSelectAllTopics}
                        className={cn(
                          'h-9 shrink-0 px-2.5 text-fluid-2xs',
                          topicIds.length === 0
                            ? 'text-primary hover:bg-primary-soft'
                            : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                        )}
                      >
                        {topicIds.length === 0 && <Check aria-hidden />}
                        All topics
                      </Button>
                    </div>

                    {groupTopicsByChapter(categories).map((group) => (
                      <section
                        key={group.chapter}
                        className="rounded-xl border border-border/60 bg-card p-2.5"
                      >
                        <div className="mb-2 flex items-start justify-between gap-2">
                          <h3 className="t-label min-w-0 leading-snug">{group.chapter}</h3>
                          <span className="t-meta shrink-0 text-muted-foreground">
                            {group.topics.length}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                          {group.topics.map((topic) => {
                            const active = topicIds.includes(topic.id);
                            return (
                              <button
                                key={topic.id}
                                type="button"
                                aria-pressed={active}
                                title={topic.name}
                                onClick={() =>
onTopicToggle(topic.id)
                                }
                                className={cn(
                                  focusRing,
                                  'flex min-h-11 items-start gap-1.5 rounded-lg border px-2 py-2 text-left transition-colors',
                                  active
                                    ? 'border-primary bg-primary-soft text-primary'
                                    : 'border-border bg-card hover:bg-muted',
                                )}
                              >
                                <span className="min-w-0 flex-1 break-words text-fluid-2xs font-medium leading-snug">
                                  {topic.topicName}
                                </span>
                                {topic.questionCount != null && (
                                  <span
                                    className={cn(
                                      't-meta shrink-0 tabular-nums',
                                      active ? 'text-primary' : 'text-muted-foreground',
                                    )}
                                  >
                                    {topic.questionCount}
                                  </span>
                                )}
                                <span
                                  aria-hidden="true"
                                  className={cn(
                                    'mt-0.5 grid size-3.5 shrink-0 place-items-center rounded border',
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
                      </section>
                    ))}
                  </div>
                )}
              </CollapsiblePanel>
            )}

            <CollapsiblePanel
              title="Question filters"
              description="Answer formats, question styles and difficulty mix."
            >
              <QuestionFilters
                kinds={kinds}
                onKindsChange={onKindsChange}
                types={questionTypes}
                onTypesChange={onTypesChange}
                difficulty={difficulty}
                onDifficultyChange={onDifficultyChange}
                counts={blueprint?.filters}
              />
            </CollapsiblePanel>
          </div>

          <Panel
            title="Start the test"
            description="The timer starts as soon as you begin."
            className="xl:sticky xl:top-6"
          >
            <div className="grid grid-cols-2 gap-2">
              {[
                { label: 'Questions', value: String(count) },
                { label: 'Time limit', value: formatDuration(count * 60) },
                { label: 'Subject', value: subjectLabel },
                { label: 'Chapter', value: chapterLabel },
                { label: 'Difficulty', value: difficulty },
                { label: 'Format', value: answerFormat },
                { label: 'Style', value: styleLabel },
              ].map((item) => (
                <div
                  key={item.label}
                  className="min-w-0 rounded-lg border border-border bg-surface-muted p-3"
                >
                  <p className="t-label truncate">{item.label}</p>
                  <p className="t-body mt-1 truncate font-semibold capitalize">{item.value}</p>
                </div>
              ))}
            </div>
            <p className="t-meta mt-3 text-muted-foreground">
              {assignmentId
                ? 'This attempt is linked to your assignment.'
                : 'Not linked to an assignment — open one from Assignments to start it.'}
            </p>
            {!hasScope && (
              <p className="t-meta mt-3 rounded-xl border border-dashed border-border/60 bg-surface-muted px-3 py-2 text-muted-foreground">
                Choose a subject and chapter to start.
              </p>
            )}
            {error && (
              <p className="t-meta mt-3 rounded-xl bg-destructive-soft px-2.5 py-1.5 text-destructive">
                {error}
              </p>
            )}
            <Button
              size="lg"
              className={cn(focusRing, 'mt-4 w-full')}
              disabled={
                !hasScope || startPending || loadingBlueprint || Boolean(activeAttempt)
              }
onClick={onStart}
            >
              {startPending ? 'Starting…' : 'Start graded test'}
              <ArrowRight aria-hidden />
            </Button>
            {activeAttempt && (
              <p className="t-meta mt-3 text-muted-foreground">
                Finish or discard the attempt in progress before starting a new one.
              </p>
            )}
          </Panel>
        </div>
      </WorkspacePage>
    );
}
