"use client";

import {
  useAbandonAttempt,
  useActiveAttempt,
  useMe,
  useMidterms,
  useMyAssignments,
  useQuizBlueprint,
  useSaveProgress,
  useStartAttempt,
  useSubmitAttempt,
  type StartedAttempt,
  type SubmittedAttempt,
} from "app-frontend";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Clock3,
  FileText,
  Flag,
  GraduationCap,
  Play,
  RotateCcw,
  ShieldCheck,
  X,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { AccessGate } from "@/components/access-gate";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { ScopePicker } from "@/components/scope-picker";
import { SetupPanel, SetupTabs, type SetupStep } from "@/components/setup-tabs";
import { TopicPicker } from "@/components/topic-picker";
import { formatDuration, formatPercent } from "@/lib/format";
import { resolveTopicFilter } from "@/lib/topics";
import { useIsMobile } from "@/lib/use-is-mobile";
import { useSignedIn } from "@/lib/use-auth-view";
import { cn } from "@/lib/utils";

type Step = "setup" | "quiz" | "result";
type Answers = Record<string, number | null>;
type AnswerPayload = {
  questionId: string;
  selectedOption: number | null;
  timeSpentSeconds: number;
};

const lengths = [10, 30, 50, 100, 150, 200];

export function TestFlow() {
  const signedIn = useSignedIn();
  const [subjectId, setSubjectId] = useState("");
  const [chapterId, setChapterId] = useState("");
  const [midtermId, setMidtermId] = useState("");
  const { data: profile } = useMe();
  const { data: midterms = [] } = useMidterms(
    { classId: profile?.classId ?? undefined },
    signedIn,
  );
  const { data: blueprint, isLoading: loadingBlueprint } = useQuizBlueprint({
    subjectId: subjectId || undefined,
    chapterId: chapterId || undefined,
    midtermId: midtermId || undefined,
  });
  const { data: activeAttempt, isLoading: loadingActive } = useActiveAttempt();
  const { data: assignments = [], isLoading: loadingAssignments } = useMyAssignments(
    signedIn && !activeAttempt,
    midtermId || undefined,
  );
  const startAttempt = useStartAttempt();
  const saveProgress = useSaveProgress();
  const abandonAttempt = useAbandonAttempt();
  const submitAttempt = useSubmitAttempt();

  const [step, setStep] = useState<Step>("setup");
  const [setupStep, setSetupStep] = useState<SetupStep>("details");
  const isMobile = useIsMobile();
  const [attempt, setAttempt] = useState<StartedAttempt | null>(null);
  const [result, setResult] = useState<SubmittedAttempt | null>(null);
  const [questionCount, setQuestionCount] = useState(30);
  const [selected, setSelected] = useState<string[]>([]);
  const [answers, setAnswers] = useState<Answers>({});
  const [timeSpent, setTimeSpent] = useState<Record<string, number>>({});
  const [position, setPosition] = useState(0);
  const [remaining, setRemaining] = useState(0);
  const [confirmSubmit, setConfirmSubmit] = useState(false);

  // Keep latest values for save payloads without retriggering saves on timer ticks.
  const answersRef = useRef<Answers>({});
  const timeSpentRef = useRef<Record<string, number>>({});
  const attemptRef = useRef<StartedAttempt | null>(null);
  const saveMutateRef = useRef(saveProgress.mutate);
  const autoSubmittedRef = useRef(false);
  useEffect(() => { answersRef.current = answers; }, [answers]);
  useEffect(() => { timeSpentRef.current = timeSpent; }, [timeSpent]);
  useEffect(() => { attemptRef.current = attempt; }, [attempt]);
  useEffect(() => { saveMutateRef.current = saveProgress.mutate; }, [saveProgress.mutate]);

  const buildAnswers = useCallback((): AnswerPayload[] => {
    const currentAttempt = attemptRef.current;
    if (!currentAttempt) return [];
    return currentAttempt.questions.map((question) => ({
      questionId: question.id,
      selectedOption: answersRef.current[question.id] ?? null,
      timeSpentSeconds: timeSpentRef.current[question.id] ?? 0,
    }));
  }, []);

  const persistProgress = useCallback(() => {
    const currentAttempt = attemptRef.current;
    if (!currentAttempt) return;
    saveMutateRef.current({ attemptId: currentAttempt.id, dto: { answers: buildAnswers() } });
  }, [buildAnswers]);

  // Countdown + per-question time tracking. No network calls here.
  useEffect(() => {
    if (step !== "quiz" || !attempt) return;
    const timer = window.setInterval(() => {
      setRemaining((value) => Math.max(0, value - 1));
      const id = attempt.questions[position]?.id;
      if (id) {
        timeSpentRef.current = { ...timeSpentRef.current, [id]: (timeSpentRef.current[id] ?? 0) + 1 };
        setTimeSpent(timeSpentRef.current);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [step, attempt, position]);

  const questions = attempt?.questions ?? [];
  const current = questions[position];
  const answered = questions.filter((q) => answers[q.id] !== undefined).length;
  const topicFilter = resolveTopicFilter(
    selected,
    blueprint?.categories.map((category) => category.id) ?? [],
    "test",
  );
  const subjectLabel =
    blueprint?.subjects.find((subject) => subject.id === subjectId)?.name ?? "All subjects";
  const chapterLabel =
    blueprint?.chapters.find((chapter) => chapter.id === chapterId)?.title ?? "Whole subject";
  const midtermLabel = midterms.find((midterm) => midterm.id === midtermId)?.name ?? "All midterms";

  function loadAttempt(next: StartedAttempt) {
    setAttempt(next);
    const drafts: Answers = {};
    const spent: Record<string, number> = {};
    for (const answer of next.draftAnswers ?? []) {
      drafts[answer.questionId] = answer.selectedOption;
      spent[answer.questionId] = answer.timeSpentSeconds;
    }
    setAnswers(drafts);
    setTimeSpent(spent);
    answersRef.current = drafts;
    timeSpentRef.current = spent;
    autoSubmittedRef.current = false;
    setPosition(0);
    setResult(null);
    setConfirmSubmit(false);
    const seconds = Math.max(
      0,
      // Reading the clock here sets the initial countdown for a live attempt.
      // eslint-disable-next-line react-hooks/purity
      Math.floor((new Date(next.expiresAt).getTime() - Date.now()) / 1000),
    );
    setRemaining(seconds);
    setStep("quiz");
  }

  async function begin(assignmentId?: string) {
    if (!assignmentId && topicFilter.error) return;
    const topicIds = assignmentId ? undefined : topicFilter.ids;
    const started = await startAttempt.mutateAsync({
      questionCount,
      subjectId: subjectId || undefined,
      chapterId: chapterId || undefined,
      categoryIds: topicIds,
      topicIds,
      midtermId: midtermId || undefined,
      assignmentId,
    });
    loadAttempt(started);
  }

  async function submit() {
    if (!attempt) return;
    const grade = await submitAttempt.mutateAsync({
      attemptId: attempt.id,
      dto: { answers: buildAnswers() },
    });
    setResult(grade);
    setStep("result");
  }

  async function quit() {
    if (!attempt) return;
    await abandonAttempt.mutateAsync(attempt.id);
    setAttempt(null);
    setSetupStep("details");
    setStep("setup");
  }

  function reset() {
    setAttempt(null);
    setResult(null);
    setAnswers({});
    setTimeSpent({});
    setPosition(0);
    setConfirmSubmit(false);
    setSetupStep("details");
    setStep("setup");
  }

  function toggleTopic(id: string) {
    setSelected((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  }

  const expired = step === "quiz" && remaining <= 0;

  useEffect(() => {
    if (expired && attempt && !submitAttempt.isPending && !autoSubmittedRef.current) {
      autoSubmittedRef.current = true;
      void submit();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expired, attempt, submitAttempt.isPending]);

  if (!signedIn) {
    return (
      <AccessGate
        icon={ShieldCheck}
        action="signin"
        title="Sign in to take a graded test"
        description="Graded attempts are timed, saved automatically and graded against your course question bank."
      />
    );
  }

  if (profile?.role === "student" && !profile.classId) {
    return (
      <AccessGate
        icon={GraduationCap}
        action="class"
        title="Choose your class"
        description="Graded tests use the subjects and midterms assigned to your class. Pick your semester and class to unlock them."
      />
    );
  }

  if (step === "result" && result) {
    const percentage = Math.round(result.percentage);
    return (
      <div className="mx-auto max-w-4xl space-y-6">
        <Card className="overflow-hidden">
          <CardContent className="flex flex-col items-center gap-6 py-10 text-center sm:flex-row sm:text-left">
            <div
              className="grid size-32 shrink-0 place-items-center rounded-full"
              style={{
                background: `conic-gradient(var(--color-primary) ${percentage * 3.6}deg, var(--color-muted) 0deg)`,
              }}
            >
              <div className="grid size-24 place-items-center rounded-full bg-card">
                <span className="text-3xl font-semibold">{percentage}%</span>
              </div>
            </div>
            <div className="space-y-2">
              <Badge variant={percentage >= 50 ? "success" : "destructive"}>
                {percentage >= 50 ? "Passed" : "Not passed"}
              </Badge>
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Test submitted</h1>
              <p className="text-muted-foreground">
                {result.correctCount} correct · {result.wrongCount} wrong ·{" "}
                {result.unansweredCount} unanswered · {formatDuration(result.durationSeconds)}
              </p>
              <div className="flex flex-wrap gap-3 pt-2">
                <Button onClick={reset}>
                  <RotateCcw /> New test
                </Button>
                <Link href="/results" className={buttonVariants({ variant: "outline" })}>
                  View full report
                </Link>
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="grid gap-5 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">By concept</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {result.concepts.slice(0, 8).map((item) => (
                <div key={item.concept} className="space-y-1.5">
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="truncate">{item.concept}</span>
                    <span className="text-muted-foreground">{formatPercent(item.percentage)}</span>
                  </div>
                  <Progress value={item.percentage} />
                </div>
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">By difficulty</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {result.difficulties.map((item) => (
                <div key={item.difficulty} className="space-y-1.5">
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="capitalize">{item.difficulty}</span>
                    <span className="text-muted-foreground">{formatPercent(item.percentage)}</span>
                  </div>
                  <Progress value={item.percentage} />
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-3">
          <h2 className="text-lg font-semibold">Review responses</h2>
          {result.responses.map((response) => (
            <Card key={response.questionId}>
              <CardContent className="space-y-3 pt-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="grid size-7 place-items-center rounded-md bg-muted text-xs font-semibold">
                      {response.position + 1}
                    </span>
                    <Badge variant={response.isCorrect ? "success" : "destructive"}>
                      {response.isCorrect ? <Check className="size-3" /> : <X className="size-3" />}
                      {response.isCorrect ? "Correct" : "Incorrect"}
                    </Badge>
                  </div>
                  <span className="text-xs capitalize text-muted-foreground">
                    {response.difficulty}
                  </span>
                </div>
                <p className="text-sm font-medium leading-relaxed">{response.prompt}</p>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {response.options.map((option, index) => (
                    <div
                      key={index}
                      className={cn(
                        "min-w-0 break-words rounded-md border px-3 py-2 text-xs",
                        index === response.correctOption
                          ? "border-success/40 bg-success-soft text-success"
                          : index === response.selectedOption
                            ? "border-destructive/40 bg-destructive-soft text-destructive"
                            : "border-border text-muted-foreground",
                      )}
                    >
                      {String.fromCharCode(65 + index)}. {option}
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  if (step === "quiz" && attempt) {
    const palette = (
      <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
        {questions.map((question, index) => (
          <button
            key={question.id}
            type="button"
            aria-label={`Go to question ${index + 1}`}
            onClick={() => { persistProgress(); setPosition(index); }}
            className={cn(
              "grid h-8 w-full place-items-center rounded-md border text-xs font-medium transition-colors",
              index === position
                ? "border-primary bg-primary text-primary-foreground"
                : answers[question.id] !== undefined
                  ? "border-primary/40 bg-primary-soft text-primary"
                  : "border-border hover:bg-muted",
            )}
          >
            {index + 1}
          </button>
        ))}
      </div>
    );

    const navigation = (
      <>
        <Button
          variant="outline"
          className="flex-1 sm:flex-none"
          onClick={() => {
            persistProgress();
            setPosition((value) => Math.max(0, value - 1));
          }}
          disabled={position === 0}
        >
          <ArrowLeft />
          <span className="hidden sm:inline">Previous</span>
          <span className="sm:hidden">Prev</span>
        </Button>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            className="flex-1 sm:flex-none"
            onClick={quit}
            disabled={abandonAttempt.isPending}
          >
            <span className="hidden sm:inline">Quit test</span>
            <span className="sm:hidden">Quit</span>
          </Button>
          {position === questions.length - 1 ? (
            <Button variant="success" className="flex-1 sm:flex-none" onClick={() => { persistProgress(); setConfirmSubmit(true); }}>
              <Flag />
              <span className="hidden sm:inline">Submit test</span>
              <span className="sm:hidden">Submit</span>
            </Button>
          ) : (
            <Button className="flex-1 sm:flex-none" onClick={() => {
              persistProgress();
              setPosition((value) => value + 1);
            }}>
              <span className="sm:hidden">Next</span>
              <span className="hidden sm:inline">Next question</span>
              <ArrowRight />
            </Button>
          )}
        </div>
      </>
    );

    return (
      <div className="space-y-5">
        <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-sm text-muted-foreground">Graded test</p>
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
              Question {position + 1} of {questions.length}
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={remaining < 60 ? "destructive" : "muted"}>
              <Clock3 className="size-3" /> {formatDuration(remaining)}
            </Badge>
            <Badge variant="primary">{answered} answered</Badge>
          </div>
        </header>

        <Progress value={((position + 1) / questions.length) * 100} />

        <div className="grid gap-5 lg:grid-cols-[1fr_220px]">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-3">
                <Badge variant="muted">{current?.concept}</Badge>
                <Badge variant="outline" className="capitalize">{current?.difficulty}</Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-5">
              <p className="text-base font-medium leading-relaxed">{current?.prompt}</p>
              {current?.imageUrl && (
                // Signed Supabase URLs can point to any project host.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={current.imageUrl}
                  alt="Question illustration"
                  className="max-h-80 w-full rounded-lg border border-border object-contain"
                />
              )}
              {current?.attachmentUrl && (
                <a
                  href={current.attachmentUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm text-primary hover:bg-muted"
                >
                  <FileText className="size-4" />
                  {current.attachmentTitle || "Question PDF"}
                </a>
              )}
              <div className="grid gap-2">
                {current?.options.map((option, index) => {
                  const chosen = answers[current.id] === index;
                  return (
                    <button
                      key={index}
                      type="button"
                      onClick={() => {
                        const next = { ...answersRef.current, [current.id]: index };
                        answersRef.current = next;
                        setAnswers(next);
                      }}
                      className={cn(
                        "flex items-start gap-2.5 rounded-lg border px-3 py-3 text-left text-sm transition-colors sm:items-center sm:gap-3 sm:px-4",
                        chosen
                          ? "border-primary bg-primary-soft text-primary"
                          : "border-border hover:bg-muted",
                      )}
                    >
                      <span className="grid size-6 shrink-0 place-items-center rounded-full border border-current text-[11px] font-semibold">
                        {String.fromCharCode(65 + index)}
                      </span>
                      <span className="flex-1">{option}</span>
                      {chosen && <Check className="size-4" />}
                    </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          <Card className="hidden h-fit lg:block">
            <CardHeader>
              <CardTitle className="text-sm">Question palette</CardTitle>
            </CardHeader>
            <CardContent>
              {palette}
              {saveProgress.isPending && (
                <p className="pt-3 text-center text-xs text-muted-foreground">Saving…</p>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="flex gap-2 sm:hidden">{navigation}</div>

        <details className="rounded-lg border border-border bg-card p-3 sm:hidden">
          <summary className="cursor-pointer text-sm font-medium">
            Question list ({questions.length})
          </summary>
          <div className="mt-3 max-h-64 overflow-y-auto">{palette}</div>
          {saveProgress.isPending && (
            <p className="pt-2 text-center text-xs text-muted-foreground">Saving…</p>
          )}
        </details>

        <div className="hidden flex-wrap items-center justify-between gap-3 sm:flex">{navigation}</div>

        {confirmSubmit && (
          <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/40 p-4 backdrop-blur-sm">
            <Card className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto">
              <CardHeader>
                <CardTitle>Submit your test?</CardTitle>
                <CardDescription>
                  You answered {answered} of {questions.length} questions. You cannot change
                  answers after submitting.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-2 sm:flex-row">
                <Button
                  className="flex-1"
                  onClick={() => void submit()}
                  disabled={submitAttempt.isPending}
                >
                  {submitAttempt.isPending ? "Submitting…" : "Yes, submit"}
                </Button>
                <Button variant="outline" className="flex-1" onClick={() => setConfirmSubmit(false)}>
                  Keep working
                </Button>
              </CardContent>
            </Card>
          </div>
        )}

        {submitAttempt.isError && (
          <p className="text-sm text-destructive" role="alert">
            Could not submit the test. Please try again.
          </p>
        )}
      </div>
    );
  }

  // Setup step
  const detailsContent = (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Midterm</CardTitle>
          <CardDescription>
            Each midterm has its own subjects, chapters and quizzes. Choose one to see its quiz.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <select
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
            value={midtermId}
            onChange={(event) => {
              setMidtermId(event.target.value);
              setSubjectId("");
              setChapterId("");
              setSelected([]);
            }}
          >
            <option value="">All midterms</option>
            {midterms.map((midterm) => (
              <option key={midterm.id} value={midterm.id}>
                {midterm.name}
              </option>
            ))}
          </select>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Assigned quizzes</CardTitle>
          <CardDescription>
            Quizzes assigned by your instructor use their exact scope and question count.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {loadingAssignments ? (
            <Skeleton className="h-16 w-full rounded-lg" />
          ) : assignments.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              You have no assigned quizzes right now. You can still start a test below.
            </p>
          ) : (
            assignments.map((assignment) => (
              <div
                key={assignment.id}
                className="flex flex-col gap-3 rounded-lg border border-border px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium">{assignment.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {assignment.subjectName ?? "Subject"} · {assignment.questionCount} questions
                    {assignment.midtermName ? ` · ${assignment.midtermName}` : ""}
                    {assignment.chapterId ? " · chapter quiz" : ""}
                    {assignment.topicIds.length ? ` · ${assignment.topicIds.length} topics` : ""}
                  </p>
                  {assignment.dueAt && (
                    <p className="text-xs text-muted-foreground">
                      Due {new Date(assignment.dueAt).toLocaleString()}
                    </p>
                  )}
                </div>
                <Button
                  size="sm"
                  className="w-full sm:w-auto"
                  onClick={() => void begin(assignment.id)}
                  disabled={startAttempt.isPending || Boolean(activeAttempt)}
                >
                  <Play /> Start assignment
                </Button>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Number of questions</CardTitle>
          <CardDescription>Pick a length that fits your revision.</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap">
          {lengths.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={questionCount === value}
              onClick={() => setQuestionCount(value)}
              className={cn(
                "flex flex-col items-center justify-center gap-0.5 rounded-xl border px-2 py-3 transition-colors sm:flex-row sm:gap-2 sm:px-5 sm:py-2.5",
                questionCount === value
                  ? "border-primary bg-primary-soft text-primary"
                  : "border-border hover:bg-muted",
              )}
            >
              <span className="text-lg font-semibold leading-none tabular-nums sm:text-sm">
                {value}
              </span>
              <span className="text-[11px] leading-none opacity-70 sm:text-sm">questions</span>
            </button>
          ))}
        </CardContent>
      </Card>

      {(blueprint?.subjects?.length || blueprint?.chapters?.length) ? (
        <Card>
          <CardHeader>
            <CardTitle>Subject &amp; chapter</CardTitle>
            <CardDescription>Narrow the paper before choosing topics.</CardDescription>
          </CardHeader>
          <CardContent>
            <ScopePicker
              subjects={blueprint?.subjects ?? []}
              chapters={blueprint?.chapters ?? []}
              subjectId={subjectId}
              chapterId={chapterId}
              onSubjectChange={(id) => {
                setSubjectId(id);
                setChapterId("");
                setSelected([]);
              }}
              onChapterChange={(id) => {
                setChapterId(id);
                setSelected([]);
              }}
            />
          </CardContent>
        </Card>
      ) : null}

      {isMobile && (
        <Button className="w-full" onClick={() => setSetupStep("topics")}>
          Next: topics <ArrowRight />
        </Button>
      )}
    </>
  );

  const topicsContent = (
    <>
      {(loadingBlueprint || Boolean(blueprint?.categories?.length)) && (
        <Card>
          <CardHeader>
            <CardTitle>Topic areas</CardTitle>
            <CardDescription>
              Topics are grouped by chapter. Choose a few boxes, or keep all topics for a mixed paper.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loadingBlueprint ? (
              <div className="space-y-2">
                {[0, 1, 2].map((i) => <Skeleton key={i} className="h-24 rounded-lg" />)}
              </div>
            ) : (
              <TopicPicker
                topics={blueprint?.categories ?? []}
                selected={selected}
                onToggle={toggleTopic}
                onSelectAll={() => setSelected([])}
                mode="test"
              />
            )}
          </CardContent>
        </Card>
      )}

      {isMobile && (
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={() => setSetupStep("details")}>
            <ArrowLeft /> Back
          </Button>
          <Button
            className="flex-1"
            onClick={() => setSetupStep("start")}
            disabled={Boolean(topicFilter.error)}
          >
            Review <ArrowRight />
          </Button>
        </div>
      )}
    </>
  );

  const reviewContent = (
    <Card>
      <CardHeader>
        <CardTitle>Ready to start?</CardTitle>
        <CardDescription>Check your choices before the timer begins.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-border p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              Questions
            </p>
            <p className="mt-1 text-sm font-semibold tabular-nums">{questionCount}</p>
          </div>
          <div className="rounded-lg border border-border p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              Midterm
            </p>
            <p className="mt-1 break-words text-sm font-semibold">{midtermLabel}</p>
          </div>
          <div className="rounded-lg border border-border p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              Subject
            </p>
            <p className="mt-1 break-words text-sm font-semibold">{subjectLabel}</p>
          </div>
          <div className="rounded-lg border border-border p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              Chapter
            </p>
            <p className="mt-1 break-words text-sm font-semibold">{chapterLabel}</p>
          </div>
        </div>
        <div className="rounded-lg border border-border bg-surface-muted p-3 text-sm">
          <span className="text-muted-foreground">Topics: </span>
          <span className="font-medium">
            {topicFilter.isAll
              ? "All topics (mixed)"
              : `${topicFilter.ids?.length ?? 0} selected`}
          </span>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted-foreground">
            Time limit: <span className="font-medium text-foreground">{questionCount} minutes</span> (1 min/question). Progress saves when you move between questions.
          </p>
          <Button
            size="lg"
            className="w-full sm:w-auto"
            onClick={() => void begin()}
            disabled={
              startAttempt.isPending || Boolean(activeAttempt) || Boolean(topicFilter.error)
            }
          >
            {startAttempt.isPending ? "Preparing…" : "Start graded test"}
            <ArrowRight />
          </Button>
        </div>
        {startAttempt.isError && (
          <p className="text-sm text-destructive" role="alert">
            {startAttempt.error instanceof Error && startAttempt.error.message
              ? startAttempt.error.message
              : "Could not start a test. You may have reached your attempt limit or already have an active attempt."}
          </p>
        )}
        {isMobile && (
          <Button
            variant="ghost"
            className="w-full"
            onClick={() => setSetupStep("topics")}
          >
            <ArrowLeft /> Back to topics
          </Button>
        )}
      </CardContent>
    </Card>
  );

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header className="space-y-1">
        <Badge variant="primary"><ShieldCheck className="size-3" /> Graded mode</Badge>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Set up your test</h1>
        <p className="text-muted-foreground">
          Timed, saved as you go, graded when you submit. Requires sign-in.
        </p>
      </header>

      {loadingActive ? (
        <Skeleton className="h-32 w-full rounded-xl" />
      ) : activeAttempt ? (
        <Card className="border-primary/30 bg-primary-soft">
          <CardContent className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <AlertTriangle className="size-5 shrink-0 text-primary" />
              <div>
                <p className="font-medium">You have a test in progress</p>
                <p className="text-sm text-muted-foreground">
                  {activeAttempt.questionCount} questions · expires{" "}
                  {new Date(activeAttempt.expiresAt).toLocaleString()}
                </p>
              </div>
            </div>
            <Button onClick={() => loadAttempt(activeAttempt)}>
              <Play /> Resume test
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {isMobile && <SetupTabs step={setupStep} onChange={setSetupStep} />}

      {isMobile ? (
        <SetupPanel step={setupStep}>
          {setupStep === "details"
            ? detailsContent
            : setupStep === "topics"
              ? topicsContent
              : reviewContent}
        </SetupPanel>
      ) : (
        <div className="space-y-6">
          {detailsContent}
          {topicsContent}
          {reviewContent}
        </div>
      )}
    </div>
  );
}
