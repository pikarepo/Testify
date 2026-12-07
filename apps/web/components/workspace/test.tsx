'use client';

import type { QuestionTypeFilter, StartedQuestion } from 'app-frontend';
import type { SubmitAttemptDTO } from 'app-shared';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleHelp,
  Clock3,
  Flag,
  Inbox,
  Play,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { focusRing, StatusPill } from '@/components/workspace/primitives';
import { formatDate, formatDuration, formatPercent } from '@/lib/format';
import {
  useAbandonAttempt,
  useActiveAttempt,
  useSaveProgress,
  useStartAttempt,
  useStudentBlueprint,
  useSubmitAttempt,
} from '@/lib/student/hooks';
import { groupTopicsByChapter, QUESTION_KIND_LABELS, type QuestionKindFilter } from '@/lib/topics';
import { cn } from '@/lib/utils';
import { QuestionFilters } from './question-filters';
import { useWorkspaceScope } from './scope';
import { ALL_CHAPTERS, resolveChapterId, SubjectChapterPicker } from './subject-chapter-picker';
import { AccessGate, CollapsiblePanel, Empty, Kpi, KpiRow, Panel, WorkspacePage } from './ui';

type Step = 'setup' | 'quiz' | 'result';
type Answers = Record<string, number | null>;

const LENGTHS = [10, 20, 30, 50, 100];
const PALETTE_PAGE = 30;

function kindOf(question: StartedQuestion): QuestionKindFilter {
  return question.questionKind === 'short_answer' || question.questionKind === 'long_answer'
    ? question.questionKind
    : 'mcq';
}

function isWritten(question: StartedQuestion) {
  return kindOf(question) !== 'mcq';
}

function clock(seconds: number) {
  const safe = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function buildAnswers(
  questions: StartedQuestion[],
  answers: Answers,
  texts: Record<string, string>,
  timeSpent: Record<string, number>,
): SubmitAttemptDTO['answers'] {
  return questions.map((question) => ({
    questionId: question.id,
    selectedOption: answers[question.id] ?? null,
    answerText: texts[question.id]?.trim() || null,
    timeSpentSeconds: timeSpent[question.id] ?? 0,
  }));
}

export function TestPage() {
  const { access, currentMidtermId, currentMidtermName, needsClass } = useWorkspaceScope();

  const [step, setStep] = useState<Step>('setup');
  const [attempt, setAttempt] = useState<ReturnType<typeof useStartAttempt>['data'] | null>(null);
  const [result, setResult] = useState<ReturnType<typeof useSubmitAttempt>['data'] | null>(null);
  const [subjectId, setSubjectId] = useState('');
  const [chapterId, setChapterId] = useState('');
  const [topicIds, setTopicIds] = useState<string[]>([]);
  const [count, setCount] = useState(30);
  const [kinds, setKinds] = useState<QuestionKindFilter[]>([]);
  const [questionTypes, setQuestionTypes] = useState<QuestionTypeFilter[]>([]);
  const [difficulty, setDifficulty] = useState<'mixed' | 'easy' | 'moderate' | 'difficult'>(
    'mixed',
  );
  const [answers, setAnswers] = useState<Answers>({});
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [timeSpent, setTimeSpent] = useState<Record<string, number>>({});
  const [position, setPosition] = useState(0);
  const [remaining, setRemaining] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [assignmentId, setAssignmentId] = useState('');
  // The countdown must tick once before it can trigger an auto-submit.
  const [timerReady, setTimerReady] = useState(false);

  const resolvedChapterId = resolveChapterId(chapterId);

  // Queries run after the state they depend on, so the filter counts match the
  // current selection instead of a stale first render.
  const { data: activeAttempt, isLoading: loadingActive } = useActiveAttempt();
  const { data: blueprint, isLoading: loadingBlueprint } = useStudentBlueprint({
    subjectId: subjectId || undefined,
    chapterId: resolvedChapterId,
    midtermId: currentMidtermId || undefined,
    questionKinds: kinds.length ? kinds : undefined,
    types: questionTypes.length ? questionTypes : undefined,
    difficultyMode: difficulty,
  });
  const startAttempt = useStartAttempt();
  const saveProgress = useSaveProgress();
  const submitAttempt = useSubmitAttempt();
  const abandonAttempt = useAbandonAttempt();

  // Zero until the client starts the attempt; Date.now() must not run during prerender.
  const questionStart = useRef(0);
  const dirtyRef = useRef(false);
  const submittedRef = useRef(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requested = Number(params.get('count'));
    const assignment = params.get('assignmentId') ?? '';
    const subject = params.get('subjectId') ?? '';
    const chapter = params.get('chapterId') ?? '';
    queueMicrotask(() => {
      if (Number.isFinite(requested) && LENGTHS.includes(requested)) setCount(requested);
      if (assignment) setAssignmentId(assignment);
      if (subject) setSubjectId(subject);
      if (chapter) setChapterId(chapter);
    });
  }, []);

  const questions = useMemo(() => attempt?.questions ?? [], [attempt]);
  const current = questions[position];

  // Countdown from the server expiry, never a client-invented duration.
  useEffect(() => {
    if (step !== 'quiz' || !attempt) return;
    const expires = new Date(attempt.expiresAt).getTime();
    const tick = () => {
      setRemaining(Math.max(0, (expires - Date.now()) / 1000));
      setTimerReady(true);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [step, attempt]);

  // Autosave: patch the draft a few seconds after the last change. The mutate
  // function lives in a ref so the 1s countdown re-render cannot reset the timer.
  const saveMutateRef = useRef(saveProgress.mutate);
  useEffect(() => {
    saveMutateRef.current = saveProgress.mutate;
  }, [saveProgress.mutate]);

  useEffect(() => {
    if (step !== 'quiz' || !attempt || !dirtyRef.current) return;
    const attemptId = attempt.id;
    const answersPayload = questions.map((question) => ({
      questionId: question.id,
      selectedOption: answers[question.id] ?? null,
      answerText: texts[question.id]?.trim() || null,
      timeSpentSeconds: timeSpent[question.id] ?? 0,
    }));
    const id = window.setTimeout(() => {
      dirtyRef.current = false;
      saveMutateRef.current(
        {
          attemptId,
          dto: { answers: answersPayload },
        },
        { onSuccess: (saved) => setSavedAt(saved.savedAt) },
      );
    }, 3500);
    return () => window.clearTimeout(id);
  }, [answers, texts, timeSpent, step, attempt, questions]);


  async function submit() {
    if (!attempt || submittedRef.current) return;
    submittedRef.current = true;
    setError('');
    try {
      const grade = await submitAttempt.mutateAsync({
        attemptId: attempt.id,
        dto: { answers: buildAnswers(questions, answers, texts, timeSpent) },
      });
      setResult(grade);
      setAttempt(null);
      setStep('result');
    } catch (cause) {
      submittedRef.current = false;
      setError(cause instanceof Error ? cause.message : 'Could not submit this attempt.');
    }
  }

  // Auto-submit once the server expiry passes.
  useEffect(() => {
    if (step === 'quiz' && attempt && timerReady && remaining <= 0 && !submittedRef.current) {
      void submit();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remaining, step, attempt, timerReady]);

  function goTo(index: number) {
    const clamped = Math.max(0, Math.min(questions.length - 1, index));
    if (current) {
      const started = questionStart.current || Date.now();
      const spent = Math.round((Date.now() - started) / 1000);
      setTimeSpent((prev) => ({
        ...prev,
        [current.id]: (prev[current.id] ?? 0) + Math.max(0, spent),
      }));
    }
    questionStart.current = Date.now();
    setPosition(clamped);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function resume(source: NonNullable<typeof activeAttempt>) {
    const draftAnswers: Answers = {};
    const draftTexts: Record<string, string> = {};
    for (const draft of source.draftAnswers ?? []) {
      draftAnswers[draft.questionId] = draft.selectedOption ?? null;
      if (draft.answerText) draftTexts[draft.questionId] = draft.answerText;
    }
    setAttempt(source);
    setAnswers(draftAnswers);
    setTexts(draftTexts);
    setTimeSpent({});
    setPosition(0);
    setStep('quiz');
    questionStart.current = Date.now();
    submittedRef.current = false;
  }

  function reset() {
    setStep('setup');
    setAttempt(null);
    setResult(null);
    setAnswers({});
    setTexts({});
    setTimeSpent({});
    setPosition(0);
    setConfirmOpen(false);
    setError('');
    submittedRef.current = false;
  }

  if (access.loading) {
    return (
      <WorkspacePage icon={ShieldCheck} title="Loading workspace" description="Checking your class access…">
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
        description="Verify your class enrollment code to take timed tests from your class bank."
        action="class"
      />
    );
  }

  if (step === 'setup') {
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
                  onClick={() => resume(activeAttempt)}
                >
                  <Play aria-hidden /> Resume
                </Button>
                <Button
                  variant="outline"
                  className=""
                  disabled={abandonAttempt.isPending}
                  onClick={() =>
                    abandonAttempt.mutate(activeAttempt.id, { onSuccess: () => reset() })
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
                    onClick={() => setCount(value)}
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
                  setSubjectId(nextSubjectId);
                  setChapterId('');
                  setTopicIds([]);
                }}
                onChapterChange={(nextChapterId) => {
                  setChapterId(nextChapterId);
                  setTopicIds([]);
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
                        onClick={() => setTopicIds([])}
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
                                  setTopicIds((current) =>
                                    active
                                      ? current.filter((id) => id !== topic.id)
                                      : [...current, topic.id],
                                  )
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
                onKindsChange={setKinds}
                types={questionTypes}
                onTypesChange={setQuestionTypes}
                difficulty={difficulty}
                onDifficultyChange={setDifficulty}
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
                !hasScope || startAttempt.isPending || loadingBlueprint || Boolean(activeAttempt)
              }
              onClick={() => {
                setError('');
                startAttempt.mutate(
                  {
                    questionCount: count,
                    subjectId: assignmentId ? undefined : subjectId || undefined,
                    chapterId: assignmentId ? undefined : resolvedChapterId,
                    topicIds: assignmentId || !topicIds.length ? undefined : topicIds,
                    categoryIds: assignmentId || !topicIds.length ? undefined : topicIds,
                    midtermId: currentMidtermId || undefined,
                    questionKinds: kinds.length ? kinds : undefined,
                    types: questionTypes.length ? questionTypes : undefined,
                    difficultyMode: difficulty,
                    assignmentId: assignmentId || undefined,
                  },
                  {
                    onSuccess: (started) => resume(started),
                    onError: (cause) =>
                      setError(
                        cause instanceof Error ? cause.message : 'Could not start the test.',
                      ),
                  },
                );
              }}
            >
              {startAttempt.isPending ? 'Starting…' : 'Start graded test'}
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

  if (step === 'result') {
    const grade = result;
    if (!grade) {
      return (
        <WorkspacePage icon={ShieldCheck} title="Test submitted">
          <Panel title="Result unavailable">
            <Empty
              icon={Inbox}
              title="The result could not be displayed."
              description="Open Results to see this attempt."
              action={
                <Button className="h-9 min-h-11 sm:min-h-9 text-fluid-2xs" onClick={reset}>
                  Start another
                </Button>
              }
            />
          </Panel>
        </WorkspacePage>
      );
    }

    return (
      <WorkspacePage
        icon={ShieldCheck}
        title="Test submitted"
        description={`${grade.correctCount} correct · ${formatPercent(grade.percentage)} score`}
        meta={
          <StatusPill tone={grade.percentage >= 50 ? 'success' : 'danger'}>
            {grade.percentage >= 50 ? 'Passed' : 'Below pass mark'}
          </StatusPill>
        }
        actions={
          <Button
            variant="outline"
            className="h-9 min-h-11 sm:min-h-9 text-fluid-2xs"
            onClick={reset}
          >
            <RotateCcw aria-hidden /> New test
          </Button>
        }
      >
        <KpiRow>
          <Kpi label="Score" value={formatPercent(grade.percentage)} icon={ShieldCheck} />
          <Kpi label="Correct" value={grade.correctCount} icon={Check} tone="success" />
          <Kpi label="Wrong" value={grade.wrongCount} icon={X} tone="danger" />
          <Kpi
            label="Pending review"
            value={grade.pendingReviewCount}
            icon={Clock3}
            tone="warning"
          />
        </KpiRow>

        <Panel title="Accuracy" description={`${grade.gradedCount} auto-graded responses`}>
          <Progress
            value={grade.percentage}
            className="h-2"
            indicatorClassName={grade.percentage >= 50 ? 'bg-success' : 'bg-destructive'}
            label="Test score"
          />
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div>
              <p className="t-label">Questions</p>
              <p className="t-body font-medium tabular-nums">{grade.total}</p>
            </div>
            <div>
              <p className="t-label">Unanswered</p>
              <p className="t-body font-medium tabular-nums">{grade.unansweredCount}</p>
            </div>
            <div>
              <p className="t-label">Duration</p>
              <p className="t-body font-medium tabular-nums">
                {formatDuration(grade.durationSeconds)}
              </p>
            </div>
            <div>
              <p className="t-label">Score</p>
              <p className="t-body font-medium tabular-nums">{Math.round(grade.score)}</p>
            </div>
          </div>
        </Panel>

        <div className="grid min-w-0 items-start gap-3.5 lg:grid-cols-3">
          <Panel title="By concept" count={grade.concepts.length} flush>
            <ul className="divide-y divide-border">
              {grade.concepts.slice(0, 8).map((concept) => (
                <li key={concept.categoryId} className="list-row">
                  <div className="flex items-center justify-between gap-2">
                    <p className="t-meta min-w-0 truncate" title={concept.concept}>
                      {concept.concept}
                    </p>
                    <span className="shrink-0 text-fluid-2xs font-medium tabular-nums">
                      {formatPercent(concept.percentage)}
                    </span>
                  </div>
                  <Progress
                    value={concept.percentage}
                    className="mt-1.5 h-1"
                    indicatorClassName={concept.percentage < 50 ? 'bg-warning' : 'bg-primary'}
                    label={concept.concept}
                  />
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title="By difficulty" count={grade.difficulties.length} flush>
            <ul className="divide-y divide-border">
              {grade.difficulties.map((row) => (
                <li key={row.difficulty} className="list-row">
                  <div className="flex items-center justify-between gap-2">
                    <p className="t-meta capitalize">{row.difficulty}</p>
                    <span className="text-fluid-2xs font-medium tabular-nums">
                      {formatPercent(row.percentage)}
                    </span>
                  </div>
                  <p className="t-meta text-muted-foreground">
                    {row.correct}/{row.total} correct
                  </p>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title="By format" count={grade.byQuestionKind.length} flush>
            <ul className="divide-y divide-border">
              {grade.byQuestionKind.map((row) => (
                <li key={row.questionKind} className="list-row">
                  <div className="flex items-center justify-between gap-2">
                    <p className="t-meta">{QUESTION_KIND_LABELS[row.questionKind]}</p>
                    <span className="text-fluid-2xs font-medium tabular-nums">
                      {formatPercent(row.percentage)}
                    </span>
                  </div>
                  <p className="t-meta text-muted-foreground">
                    {row.correct}/{row.total} correct
                    {row.pending ? ` · ${row.pending} pending` : ''}
                  </p>
                </li>
              ))}
            </ul>
          </Panel>
        </div>

        <Panel title="Response review" description="Every question in this attempt." flush>
          <ul className="divide-y divide-border">
            {grade.responses.map((response, index) => {
              const written =
                response.questionKind === 'short_answer' || response.questionKind === 'long_answer';
              const pending = response.gradingStatus === 'pending_review';
              return (
                <li key={response.questionId} className="list-row">
                  <div className="flex min-w-0 items-start justify-between gap-2">
                    <p className="t-body min-w-0 flex-1 font-medium">
                      <span className="mr-1.5 tabular-nums text-muted-foreground">
                        {index + 1}.
                      </span>
                      {response.prompt}
                    </p>
                    <span
                      className={cn(
                        'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-fluid-2xs font-medium',
                        pending
                          ? 'bg-warning-soft text-warning'
                          : response.isCorrect
                            ? 'bg-success-soft text-success'
                            : 'bg-destructive-soft text-destructive',
                      )}
                    >
                      {pending ? 'Pending' : response.isCorrect ? 'Correct' : 'Wrong'}
                    </span>
                  </div>
                  <p className="t-meta mt-1 whitespace-pre-wrap break-words rounded-xl border border-border/60 bg-surface-muted px-2 py-1.5">
                    <span className="font-semibold text-foreground">Your answer: </span>
                    {written
                      ? response.answerText?.trim() || 'No answer'
                      : response.selectedOption == null
                        ? 'No answer'
                        : `${String.fromCharCode(65 + response.selectedOption)}. ${
                            response.options[response.selectedOption] ?? ''
                          }`}
                  </p>
                  <p className="t-meta mt-1 whitespace-pre-wrap break-words text-muted-foreground">
                    <span className="font-semibold text-foreground">Expected: </span>
                    {written
                      ? response.expectedAnswer || 'No reference answer supplied.'
                      : `${String.fromCharCode(65 + response.correctOption)}. ${
                          response.options[response.correctOption] ?? ''
                        }`}
                  </p>
                </li>
              );
            })}
          </ul>
        </Panel>
      </WorkspacePage>
    );
  }

  if (!attempt || !current) {
    return (
      <WorkspacePage icon={ShieldCheck} title="Graded test">
        <Panel title="Nothing to answer">
          <Empty
            icon={Inbox}
            title="This attempt has no questions."
            description="Start a new test, or contact your instructor if this keeps happening."
            action={
              <Button className="h-9 min-h-11 sm:min-h-9 text-fluid-2xs" onClick={reset}>
                Back to setup
              </Button>
            }
          />
        </Panel>
      </WorkspacePage>
    );
  }

  const answered = questions.filter((question) =>
    isWritten(question) ? Boolean((texts[question.id] ?? '').trim()) : answers[question.id] != null,
  ).length;
  const last = position === questions.length - 1;
  const paletteStart = Math.floor(position / PALETTE_PAGE) * PALETTE_PAGE;
  const progressValue = ((position + 1) / questions.length) * 100;
  const lowTime = remaining < 300;

  const submitDialog = confirmOpen && (
    <Panel
      title="Submit this test?"
      description="Once submitted, answers cannot be changed."
      className="border-warning/40"
    >
      <p className="t-body">
        You answered {answered} of {questions.length} questions.{' '}
        {questions.length - answered > 0
          ? `${questions.length - answered} unanswered will be marked as no answer.`
          : 'Everything is answered.'}
      </p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        <Button
          className="h-9 min-h-11 sm:min-h-9 text-fluid-2xs"
          disabled={submitAttempt.isPending}
          onClick={() => void submit()}
        >
          {submitAttempt.isPending ? 'Submitting…' : 'Submit now'}
        </Button>
        <Button
          variant="outline"
          className="h-9 min-h-11 sm:min-h-9 text-fluid-2xs"
          onClick={() => setConfirmOpen(false)}
        >
          Keep answering
        </Button>
      </div>
      {error && <p className="t-meta mt-2 text-destructive">{error}</p>}
    </Panel>
  );

  return (
    <WorkspacePage
      icon={ShieldCheck}
      title={`Question ${position + 1} of ${questions.length}`}
      description="Graded test · answers save automatically."
      meta={
        <>
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium tabular-nums',
              lowTime ? 'bg-destructive-soft text-destructive' : 'bg-primary-soft text-primary',
            )}
          >
            <Clock3 className="size-3" aria-hidden /> {clock(remaining)}
          </span>
          <span>{answered} answered</span>
          {savedAt && <span className="hidden sm:inline">Saved</span>}
        </>
      }
      actions={
        <Button
          size="sm"
          className="h-9 min-h-9 px-2.5 text-fluid-2xs sm:px-3"
          onClick={() => setConfirmOpen(true)}
        >
          <Flag aria-hidden />
          <span className="hidden sm:inline">Submit test</span>
          <span className="sm:hidden">Submit</span>
        </Button>
      }
    >
      <div className="grid min-w-0 items-start gap-3.5 lg:grid-cols-[minmax(0,1fr)_minmax(0,15rem)]">
        <div className="app-stack min-w-0">
          {submitDialog}
          <Panel className="overflow-hidden border-border/60 shadow-card" flush>
            <div className="relative">
              <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-primary/8 via-primary/3 to-transparent" />
              <div className="relative border-b border-border/50 px-4 py-3 sm:px-5 sm:py-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2 text-sm font-medium">
                    <span className="size-2 rounded-full bg-destructive/70" />
                    <span className="size-2 rounded-full bg-warning" />
                    <span className="size-2 rounded-full bg-success" />
                    <span className="ml-2 truncate text-muted-foreground sm:ml-3">Graded test</span>
                  </div>
                  <Badge variant={lowTime ? 'destructive' : 'success'}>
                    {lowTime ? 'Time low' : 'Autosaving'}
                  </Badge>
                </div>
              </div>

              <div className="relative px-4 py-4 sm:px-5 sm:py-5">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={current.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.22, ease: 'easeOut' }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span className="min-w-0 truncate pr-2">{current.concept || 'Graded question'}</span>
                      <div className="flex shrink-0 items-center gap-2">
                        <Badge variant="muted" className="capitalize">{current.difficulty}</Badge>
                        <Badge variant="primary">{QUESTION_KIND_LABELS[kindOf(current)]}</Badge>
                      </div>
                    </div>

                    <div className="mt-4 flex items-start gap-3">
                      <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary ring-1 ring-inset ring-primary/15">
                        <CircleHelp className="size-4" aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="t-meta text-muted-foreground">Question {position + 1} of {questions.length}</p>
                        <p
                          dir="auto"
                          className="mt-1 whitespace-pre-wrap break-words text-pretty text-sm font-medium leading-relaxed sm:text-[0.95rem]"
                        >
                          {current.prompt}
                        </p>
                      </div>
                      <span
                        className={cn(
                          'ml-auto hidden shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-fluid-2xs font-medium tabular-nums ring-1 ring-inset sm:inline-flex',
                          lowTime
                            ? 'bg-destructive-soft text-destructive ring-destructive/20'
                            : 'bg-primary-soft text-primary ring-primary/15',
                        )}
                      >
                        <Clock3 className="size-3" aria-hidden /> {clock(remaining)}
                      </span>
                    </div>

                    {current.imageUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={current.imageUrl}
                        alt="Question illustration"
                        className="mt-4 max-h-64 w-auto max-w-full rounded-xl border border-border/60 object-contain"
                      />
                    )}

                    <div className="mt-5 space-y-2">
                      {isWritten(current) ? (
                        <textarea
                          value={texts[current.id] ?? ''}
                          onChange={(event) => {
                            dirtyRef.current = true;
                            const value = event.target.value;
                            setTexts((prev) => ({ ...prev, [current.id]: value }));
                          }}
                          rows={4}
                          placeholder="Write your answer…"
                          className="w-full rounded-xl border border-input bg-surface p-3 text-fluid-sm shadow-2xs transition-[color,background-color,border-color,box-shadow] duration-200 ease-out outline-none focus-visible:border-primary/60 focus-visible:ring-2 focus-visible:ring-ring/20"
                        />
                      ) : (
                        current.options.map((option, index) => {
                          const selected = answers[current.id] === index;
                          return (
                            <button
                              key={index}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => {
                                dirtyRef.current = true;
                                setAnswers((prev) => ({ ...prev, [current.id]: index }));
                              }}
                              className={cn(
                                'group flex w-full min-w-0 items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-sm transition-[color,background-color,border-color,box-shadow,transform] duration-200 ease-out active:scale-[0.995] motion-reduce:transform-none',
                                selected
                                  ? 'border-primary/30 bg-primary-soft/70 text-primary shadow-2xs'
                                  : 'border-border/60 bg-surface hover:border-primary/30 hover:bg-primary-soft/30',
                              )}
                            >
                              <span
                                className={cn(
                                  'grid size-5 shrink-0 place-items-center rounded-full border text-[10px] font-semibold transition-colors duration-200',
                                  selected
                                    ? 'border-primary/40 bg-primary text-primary-foreground'
                                    : 'border-current/35 text-muted-foreground group-hover:text-primary',
                                )}
                              >
                                {String.fromCharCode(65 + index)}
                              </span>
                              <span dir="auto" className="min-w-0 flex-1 break-words leading-relaxed">
                                {option}
                              </span>
                              {selected && <Check className="ml-auto size-4 shrink-0" aria-hidden />}
                            </button>
                          );
                        })
                      )}
                    </div>

                    <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-border/50 pt-4">
                      <Button
                        variant="outline"
                        className="h-9 min-h-9 text-fluid-2xs"
                        disabled={position === 0}
                        onClick={() => goTo(position - 1)}
                      >
                        <ArrowLeft aria-hidden /> Previous
                      </Button>
                      <div className="ml-auto flex items-center gap-2">
                        {last ? (
                          <Button className="h-9 min-h-9 text-fluid-2xs" onClick={() => setConfirmOpen(true)}>
                            Review & submit <ArrowRight aria-hidden />
                          </Button>
                        ) : (
                          <Button className="h-9 min-h-9 text-fluid-2xs" onClick={() => goTo(position + 1)}>
                            Next <ArrowRight aria-hidden />
                          </Button>
                        )}
                      </div>
                    </div>
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </Panel>
        </div>

        <div className="app-stack">
          <Panel title="Time" description="Countdown from the server expiry.">
            <p
              className={cn(
                'text-fluid-2xl font-semibold tabular-nums tracking-tight',
                lowTime && 'text-destructive',
              )}
            >
              {clock(remaining)}
            </p>
            <Progress value={progressValue} className="mt-2 h-1.5" label="Question progress" />
            <p className="t-meta mt-1.5 text-muted-foreground">
              {answered} of {questions.length} answered
            </p>
          </Panel>

          <Panel title="Question palette" description="Jump to any question.">
            <div className="grid grid-cols-5 gap-1.5">
              {questions
                .slice(paletteStart, paletteStart + PALETTE_PAGE)
                .map((question, offset) => {
                  const index = paletteStart + offset;
                  const active = index === position;
                  const done = isWritten(question)
                    ? Boolean((texts[question.id] ?? '').trim())
                    : answers[question.id] != null;
                  return (
                    <button
                      key={question.id}
                      type="button"
                      aria-label={`Go to question ${index + 1}`}
                      aria-current={active ? 'step' : undefined}
                      onClick={() => goTo(index)}
                      className={cn(
                        'grid min-h-9 place-items-center rounded-lg border text-fluid-2xs font-semibold tabular-nums transition-colors',
                        active
                          ? 'border-primary bg-primary text-primary-foreground'
                          : done
                            ? 'border-primary/30 bg-primary-soft text-primary'
                            : 'border-border bg-surface hover:bg-muted',
                      )}
                    >
                      {index + 1}
                    </button>
                  );
                })}
            </div>
            {questions.length > PALETTE_PAGE && (
              <p className="t-meta mt-2 text-muted-foreground">
                {paletteStart + 1}–{Math.min(paletteStart + PALETTE_PAGE, questions.length)} of{' '}
                {questions.length}
              </p>
            )}
          </Panel>
        </div>
      </div>
    </WorkspacePage>
  );
}
