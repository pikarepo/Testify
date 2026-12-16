'use client';

import {
  HttpError,
  type QuestionTypeFilter,
  type StartedQuestion,
  useVerifyAssignmentPassword,
} from 'app-frontend';
import type { submitAttemptType } from 'app-shared';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleHelp,
  Clock3,
  Flag,
  Inbox,
  ShieldCheck,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Label, Textarea } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import {
  assignmentUnlockOwner,
  clearAssignmentPassword,
  getAssignmentPassword,
  storeAssignmentPassword,
} from '@/lib/student/assignment-unlock';
import {
  useAbandonAttempt,
  useActiveAttempt,
  useSaveProgress,
  useStartAttempt,
  useStudentAssignments,
  useStudentBlueprint,
  useSubmitAttempt,
} from '@/lib/student/hooks';
import { QUESTION_KIND_LABELS, type QuestionKindFilter } from '@/lib/topics';
import { cn } from '@/lib/utils';
import { useWorkspaceScope } from './scope';
import { resolveChapterId } from './subject-chapter-picker';
import { TestResult } from './test-result';
import { TestSetup } from './test-setup';
import { AccessGate, Empty, Panel, WorkspacePage } from './ui';
import { useCountdown } from './use-countdown';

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
): submitAttemptType['answers'] {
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
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [assignmentId, setAssignmentId] = useState('');
  const [unlockPassword, setUnlockPassword] = useState('');
  const [unlockError, setUnlockError] = useState('');
  const [localPassword, setLocalPassword] = useState<{
    assignmentId: string;
    password: string;
  } | null>(null);
  const verifyPassword = useVerifyAssignmentPassword();
  const owner = assignmentUnlockOwner(access);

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
  const { data: assignments = [], isLoading: loadingAssignments } = useStudentAssignments(
    currentMidtermId || undefined,
  );
  const quizAssignment = assignmentId
    ? assignments.find((item) => item.id === assignmentId)
    : undefined;
  const storedPassword = assignmentId ? getAssignmentPassword(owner, assignmentId) : undefined;
  const assignmentPassword =
    storedPassword ??
    (localPassword?.assignmentId === assignmentId ? localPassword.password : undefined);
  const needsUnlock =
    step === 'setup' &&
    !loadingActive &&
    !activeAttempt &&
    Boolean(quizAssignment?.requiresPassword) &&
    !assignmentPassword;

  // Zero until the client starts the attempt; Date.now() must not run during prerender.
  const questionStart = useRef(0);
  const dirtyRef = useRef(false);
  const submittedRef = useRef(false);
  const positionRef = useRef(0);
  const answersRef = useRef<Answers>({});
  const textsRef = useRef<Record<string, string>>({});
  const timeSpentRef = useRef<Record<string, number>>({});

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requested = Number(params.get('count'));
    const assignment = params.get('quizId') ?? params.get('assignmentId') ?? '';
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

  const { remaining, ready: timerReady } = useCountdown(
    step === 'quiz' && !!attempt,
    attempt?.expiresAt ?? null,
  );

  // Autosave: patch the draft a few seconds after the last change. The mutate
  // function lives in a ref so the 1s countdown re-render cannot reset the timer.
  useEffect(() => {
    positionRef.current = position;
  }, [position]);
  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);
  useEffect(() => {
    textsRef.current = texts;
  }, [texts]);
  useEffect(() => {
    timeSpentRef.current = timeSpent;
  }, [timeSpent]);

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
          dto: { answers: answersPayload, currentIndex: positionRef.current },
        },
        { onSuccess: (saved) => setSavedAt(saved.savedAt) },
      );
    }, 3500);
    return () => window.clearTimeout(id);
  }, [answers, texts, timeSpent, step, attempt, questions]);

  async function unlockAssignment() {
    const trimmed = unlockPassword.trim();
    if (!trimmed) {
      setUnlockError('Enter the assignment password.');
      return;
    }
    if (!assignmentId) return;
    setUnlockError('');
    setError('');
    try {
      await verifyPassword.mutateAsync({ assignmentId, password: trimmed });
      storeAssignmentPassword(owner, assignmentId, trimmed);
      setLocalPassword({ assignmentId, password: trimmed });
      setUnlockPassword('');
    } catch (cause) {
      setUnlockError(cause instanceof Error ? cause.message : 'Could not unlock this assignment.');
    }
  }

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
  // biome-ignore lint/correctness/useExhaustiveDependencies: submit is intentionally omitted to avoid re-triggering auto-submit on render; guarded by submittedRef.
  useEffect(() => {
    if (step === 'quiz' && attempt && timerReady && remaining <= 0 && !submittedRef.current) {
      void submit();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remaining, step, attempt, timerReady]);

  function goTo(index: number) {
    const clamped = Math.max(0, Math.min(questions.length - 1, index));
    const startedAt = questionStart.current || Date.now();
    const spent = Math.max(0, Math.round((Date.now() - startedAt) / 1000));
    const nextTimeSpent = current
      ? {
          ...timeSpentRef.current,
          [current.id]: (timeSpentRef.current[current.id] ?? 0) + spent,
        }
      : timeSpentRef.current;
    if (current) {
      setTimeSpent(nextTimeSpent);
    }
    questionStart.current = Date.now();
    positionRef.current = clamped;
    setPosition(clamped);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    // Sync right away on Next/Previous so the saved answers and the question
    // left on are already on the server if the student switches device.
    // A failed sync is shown but never blocks the navigation.
    if (attempt) {
      saveMutateRef.current(
        {
          attemptId: attempt.id,
          dto: {
            answers: buildAnswers(questions, answersRef.current, textsRef.current, nextTimeSpent),
            currentIndex: clamped,
          },
        },
        {
          onSuccess: (saved) => setSavedAt(saved.savedAt),
          onError: (cause) =>
            setError(
              cause instanceof Error
                ? `Could not sync: ${cause.message}`
                : 'Could not sync your progress.',
            ),
        },
      );
    }
  }

  function resume(source: NonNullable<typeof activeAttempt>) {
    const draftAnswers: Answers = {};
    const draftTexts: Record<string, string> = {};
    for (const draft of source.draftAnswers ?? []) {
      draftAnswers[draft.questionId] = draft.selectedOption ?? null;
      if (draft.answerText) draftTexts[draft.questionId] = draft.answerText;
    }
    const savedIndex = Math.max(0, Math.min(source.questions.length - 1, source.currentIndex ?? 0));
    setAttempt(source);
    setAnswers(draftAnswers);
    setTexts(draftTexts);
    setTimeSpent({});
    answersRef.current = draftAnswers;
    textsRef.current = draftTexts;
    timeSpentRef.current = {};
    positionRef.current = savedIndex;
    setPosition(savedIndex);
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
      <WorkspacePage
        icon={ShieldCheck}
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
        description="Verify your class enrollment code to take timed tests from your class bank."
        action="class"
      />
    );
  }

  if (step === 'setup' && assignmentId && loadingAssignments) {
    return (
      <WorkspacePage icon={ShieldCheck} title="Loading assignment" description="Checking access…">
        <div className="h-32 animate-pulse rounded-2xl bg-muted" />
      </WorkspacePage>
    );
  }

  if (needsUnlock) {
    return (
      <WorkspacePage
        icon={ShieldCheck}
        title="Password required"
        description="Enter your instructor's password to open this assignment."
      >
        <Panel title="Unlock this quiz">
          <form
            className="flex max-w-md flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void unlockAssignment();
            }}
          >
            <div className="min-w-44 flex-1 space-y-2">
              <Label htmlFor="test-unlock-password">Assignment password</Label>
              <Input
                id="test-unlock-password"
                type="password"
                autoComplete="off"
                value={unlockPassword}
                onChange={(event) => setUnlockPassword(event.target.value)}
                placeholder="Ask your instructor"
              />
            </div>
            <Button type="submit" disabled={verifyPassword.isPending}>
              {verifyPassword.isPending ? 'Unlocking…' : 'Unlock'}
            </Button>
          </form>
          {unlockError ? (
            <p role="alert" className="mt-2 text-sm text-destructive">
              {unlockError}
            </p>
          ) : null}
        </Panel>
      </WorkspacePage>
    );
  }

  if (step === 'setup') {
    return (
      <TestSetup
        blueprint={blueprint}
        loadingBlueprint={loadingBlueprint}
        activeAttempt={activeAttempt ?? null}
        loadingActive={loadingActive}
        currentMidtermName={currentMidtermName}
        assignmentId={assignmentId}
        subjectId={subjectId}
        chapterId={chapterId}
        topicIds={topicIds}
        count={count}
        kinds={kinds}
        questionTypes={questionTypes}
        difficulty={difficulty}
        error={error}
        startPending={startAttempt.isPending}
        abandonPending={abandonAttempt.isPending}
        onSubjectChange={(nextSubjectId) => {
          setSubjectId(nextSubjectId);
          setChapterId('');
          setTopicIds([]);
        }}
        onChapterChange={(nextChapterId) => {
          setChapterId(nextChapterId);
          setTopicIds([]);
        }}
        onTopicToggle={(topicId) => {
          setTopicIds((current) =>
            current.includes(topicId)
              ? current.filter((id) => id !== topicId)
              : [...current, topicId],
          );
        }}
        onSelectAllTopics={() => setTopicIds([])}
        onCountChange={setCount}
        onKindsChange={setKinds}
        onTypesChange={setQuestionTypes}
        onDifficultyChange={setDifficulty}
        onStart={() => {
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
              quizId: assignmentId || undefined,
              assignmentId: assignmentId || undefined,
              // Verified in memory by the unlock step; the server re-verifies it.
              assignmentPassword: assignmentId ? assignmentPassword : undefined,
            },
            {
              onSuccess: (started) => {
                // The password was only needed once, for the start call.
                if (assignmentId) {
                  clearAssignmentPassword(owner, assignmentId);
                  setLocalPassword(null);
                }
                resume(started);
              },
              onError: (cause) => {
                if (cause instanceof HttpError && cause.status === 403 && assignmentId) {
                  clearAssignmentPassword(owner, assignmentId);
                  setLocalPassword(null);
                  setUnlockError(cause.message);
                }
                setError(cause instanceof Error ? cause.message : 'Could not start the test.');
              },
            },
          );
        }}
        onResume={() => {
          if (activeAttempt) resume(activeAttempt);
        }}
        onAbandon={() => {
          if (activeAttempt) abandonAttempt.mutate(activeAttempt.id, { onSuccess: () => reset() });
        }}
      />
    );
  }

  if (step === 'result') {
    return <TestResult grade={result ?? null} onReset={reset} />;
  }

  if (!attempt || !current) {
    return (
      <WorkspacePage icon={ShieldCheck} title="Local Test">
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
      description="Local Test · answers save automatically."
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
                    <span className="ml-2 truncate text-muted-foreground sm:ml-3">Local Test</span>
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
                      <span className="min-w-0 truncate pr-2">
                        {current.concept || 'Graded question'}
                      </span>
                      <div className="flex shrink-0 items-center gap-2">
                        <Badge variant="muted" className="capitalize">
                          {current.difficulty}
                        </Badge>
                        <Badge variant="primary">{QUESTION_KIND_LABELS[kindOf(current)]}</Badge>
                      </div>
                    </div>

                    <div className="mt-4 flex items-start gap-3">
                      <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary ring-1 ring-inset ring-primary/15">
                        <CircleHelp className="size-4" aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="t-meta text-muted-foreground">
                          Question {position + 1} of {questions.length}
                        </p>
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
                      // biome-ignore lint/performance/noImgElement: question illustration, signed URL
                      <img
                        src={current.imageUrl}
                        alt="Question illustration"
                        className="mt-4 max-h-64 w-auto max-w-full rounded-xl border border-border/60 object-contain"
                      />
                    )}
                    {current.attachmentUrl ? (
                      <div className="mt-4 space-y-2">
                        <p className="t-meta text-muted-foreground">
                          {current.attachmentTitle || 'Question attachment'}
                        </p>
                        <a
                          href={current.attachmentUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-h-9 items-center rounded-lg border border-border bg-surface px-3 text-fluid-2xs font-medium text-primary"
                        >
                          Open attachment
                        </a>
                      </div>
                    ) : null}

                    <div className="mt-5 space-y-2">
                      {isWritten(current) ? (
                        <Textarea
                          value={texts[current.id] ?? ''}
                          onChange={(event) => {
                            dirtyRef.current = true;
                            const value = event.target.value;
                            setTexts((prev) => ({ ...prev, [current.id]: value }));
                          }}
                          rows={4}
                          placeholder="Write your answer…"
                          className="min-h-24"
                        />
                      ) : (
                        current.options.map((option, index) => {
                          const selected = answers[current.id] === index;
                          return (
                            <button
                              key={`${current.id}-${option}`}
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
                              <span
                                dir="auto"
                                className="min-w-0 flex-1 break-words leading-relaxed"
                              >
                                {option}
                              </span>
                              {selected && (
                                <Check className="ml-auto size-4 shrink-0" aria-hidden />
                              )}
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
                          <Button
                            className="h-9 min-h-9 text-fluid-2xs"
                            onClick={() => setConfirmOpen(true)}
                          >
                            Review & submit <ArrowRight aria-hidden />
                          </Button>
                        ) : (
                          <Button
                            className="h-9 min-h-9 text-fluid-2xs"
                            onClick={() => goTo(position + 1)}
                          >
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
