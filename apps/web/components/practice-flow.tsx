"use client";

import {
  useMe,
  useQuizBlueprint,
  useStartPractice,
  type PracticeQuestion,
} from "app-frontend";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleHelp,
  Flag,
  GraduationCap,
  RotateCcw,
  Target,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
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
import { formatDuration } from "@/lib/format";
import { resolveTopicFilter, splitTopicLabel } from "@/lib/topics";
import { useIsMobile } from "@/lib/use-is-mobile";
import { useSignedIn } from "@/lib/use-auth-view";
import { cn } from "@/lib/utils";

type Step = "setup" | "quiz" | "result";

const lengths = [10, 30, 50, 100, 150, 200];

export function PracticeFlow() {
  const [subjectId, setSubjectId] = useState<string>("");
  const [chapterId, setChapterId] = useState<string>("");
  const { data: blueprint, isLoading: loadingBlueprint } = useQuizBlueprint({
    subjectId: subjectId || undefined,
    chapterId: chapterId || undefined,
  });
  const startPractice = useStartPractice();
  const signedIn = useSignedIn();
  const { data: profile } = useMe();

  const [step, setStep] = useState<Step>("setup");
  const [setupStep, setSetupStep] = useState<SetupStep>("details");
  const isMobile = useIsMobile();
  const [count, setCount] = useState(10);
  const [selected, setSelected] = useState<string[]>([]);
  const [questions, setQuestions] = useState<PracticeQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [position, setPosition] = useState(0);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const topic = new URLSearchParams(window.location.search).get("topic");
    if (topic) queueMicrotask(() => setSelected([topic]));
  }, []);

  useEffect(() => {
    if (step !== "quiz") return;
    const timer = window.setInterval(() => setElapsed((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [step]);

  const current = questions[position];
  const answered = Object.keys(answers).length;
  const correct = questions.filter((q) => answers[q.id] === q.correctOption).length;
  const topicFilter = resolveTopicFilter(
    selected,
    blueprint?.categories.map((category) => category.id) ?? [],
    "practice",
  );
  const subjectLabel =
    blueprint?.subjects.find((subject) => subject.id === subjectId)?.name ?? "All subjects";
  const chapterLabel =
    blueprint?.chapters.find((chapter) => chapter.id === chapterId)?.title ?? "Whole subject";

  async function begin() {
    if (topicFilter.error) return;
    const topicIds = topicFilter.ids;
    const result = await startPractice.mutateAsync({
      count,
      subjectId: subjectId || undefined,
      chapterId: chapterId || undefined,
      categoryIds: topicIds,
      topicIds,
    });
    setQuestions(result.questions);
    setAnswers({});
    setPosition(0);
    setElapsed(0);
    setStep("quiz");
  }

  function reset() {
    setStep("setup");
    setSetupStep("details");
    setQuestions([]);
    setAnswers({});
    setPosition(0);
    setElapsed(0);
  }

  function toggleTopic(id: string) {
    setSelected((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  }

  if (!signedIn) {
    return (
      <AccessGate
        icon={Target}
        action="signin"
        title="Sign in to practise"
        description="Practice sets are drawn from your course question bank, and every answer comes with feedback. Sign in with Google to choose a subject and start."
      />
    );
  }

  if (profile?.role === "student" && !profile.classId) {
    return (
      <AccessGate
        icon={GraduationCap}
        action="class"
        title="Choose your class"
        description="Practice follows the subjects assigned to your class. Pick your semester and class to unlock practice sets."
      />
    );
  }

  if (step === "setup") {
    const detailsContent = (
      <>
        <Card>
          <CardHeader>
            <CardTitle>How many questions?</CardTitle>
            <CardDescription>Choose the length that fits your session.</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap">
            {lengths.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={count === value}
                onClick={() => setCount(value)}
                className={cn(
                  "flex flex-col items-center justify-center gap-0.5 rounded-xl border px-3 py-3 transition-colors sm:flex-row sm:gap-2 sm:px-5 sm:py-2.5",
                  count === value
                    ? "border-primary bg-primary-soft text-primary"
                    : "border-border hover:bg-muted",
                )}
              >
                <span className="text-lg font-semibold leading-none tabular-nums sm:text-sm">
                  {value}
                </span>
                <span className="text-[11px] leading-none opacity-70 sm:text-sm">
                  questions
                </span>
              </button>
            ))}
          </CardContent>
        </Card>

        {(blueprint?.subjects?.length || blueprint?.chapters?.length) ? (
          <Card>
            <CardHeader>
              <CardTitle>Subject &amp; chapter</CardTitle>
              <CardDescription>Narrow the bank before choosing topics.</CardDescription>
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
          <Button
            className="w-full"
            onClick={() => setSetupStep("topics")}
          >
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
                Topics are grouped by chapter. Choose a few boxes, or keep all topics for a mixed set.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {loadingBlueprint ? (
                <div className="space-y-2">
                  {[0, 1, 2].map((i) => (
                    <Skeleton key={i} className="h-24 rounded-lg" />
                  ))}
                </div>
              ) : (
                <TopicPicker
                  topics={blueprint?.categories ?? []}
                  selected={selected}
                  onToggle={toggleTopic}
                  onSelectAll={() => setSelected([])}
                  mode="practice"
                />
              )}
            </CardContent>
          </Card>
        )}

        {isMobile && (
          <div className="flex gap-2">
            <Button
              variant="outline"
              className="flex-1"
              onClick={() => setSetupStep("details")}
            >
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
          <CardDescription>Check your choices before the questions load.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-3">
            <div className="rounded-lg border border-border p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                Questions
              </p>
              <p className="mt-1 text-sm font-semibold tabular-nums">{count}</p>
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
              Answers are revealed as you go, with the concept behind each one.
            </p>
            <Button
              size="lg"
              className="w-full sm:w-auto"
              onClick={begin}
              disabled={startPractice.isPending || Boolean(topicFilter.error)}
            >
              {startPractice.isPending ? "Preparing..." : "Start practice"}
              <ArrowRight />
            </Button>
          </div>
          {startPractice.isError && (
            <p className="text-sm text-destructive" role="alert">
              {startPractice.error instanceof Error && startPractice.error.message
                ? startPractice.error.message
                : "Could not load a practice set. Please try again."}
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
          <Badge variant="primary">Practice mode</Badge>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Set up your practice set
          </h1>
          <p className="text-muted-foreground">
            Answers are revealed as you go, with the concept behind each one.
          </p>
        </header>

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

  if (step === "result") {
    const percentage = questions.length ? Math.round((correct / questions.length) * 100) : 0;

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
              <Badge variant={percentage >= 70 ? "success" : "warning"}>
                {percentage >= 70 ? "Nice work" : "Keep going"}
              </Badge>
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Set complete</h1>
              <p className="text-muted-foreground">
                You answered {correct} of {questions.length} correctly in{" "}
                {formatDuration(elapsed)}.
              </p>
              <div className="flex flex-wrap gap-3 pt-2">
                <Button onClick={reset}>
                  <RotateCcw /> New set
                </Button>
                <a href="/topics" className={buttonVariants({ variant: "outline" })}>
                  Browse topics
                </a>
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-3">
          <h2 className="text-lg font-semibold">Review your answers</h2>
          {questions.map((question, index) => {
            const chosen = answers[question.id];
            const isCorrect = chosen === question.correctOption;
            return (
              <Card key={question.id}>
                <CardContent className="space-y-3 pt-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="grid size-7 place-items-center rounded-md bg-muted text-xs font-semibold">
                        {index + 1}
                      </span>
                      <Badge variant={isCorrect ? "success" : "destructive"}>
                        {isCorrect ? <Check className="size-3" /> : <X className="size-3" />}
                        {isCorrect ? "Correct" : "Incorrect"}
                      </Badge>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {splitTopicLabel(question.categoryName).topicName}
                    </span>
                  </div>
                  <p className="text-sm font-medium leading-relaxed">{question.prompt}</p>
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {question.options.map((option, optionIndex) => (
                      <div
                        key={optionIndex}
                        className={cn(
                          "min-w-0 break-words rounded-md border px-3 py-2 text-xs",
                          optionIndex === question.correctOption
                            ? "border-success/40 bg-success-soft text-success"
                            : optionIndex === chosen
                              ? "border-destructive/40 bg-destructive-soft text-destructive"
                              : "border-border text-muted-foreground",
                        )}
                      >
                        {String.fromCharCode(65 + optionIndex)}. {option}
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>
    );
  }

  if (!current) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-sm text-muted-foreground">
          No questions were returned for this set.
        </CardContent>
      </Card>
    );
  }

  const palette = (
    <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
      {questions.map((question, index) => (
        <button
          key={question.id}
          type="button"
          aria-label={`Go to question ${index + 1}`}
          onClick={() => setPosition(index)}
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
        onClick={() => setPosition((value) => Math.max(0, value - 1))}
        disabled={position === 0}
      >
        <ArrowLeft /> Previous
      </Button>
      {position === questions.length - 1 ? (
        <Button variant="success" className="flex-1 sm:flex-none" onClick={() => setStep("result")}>
          <Flag /> Finish set
        </Button>
      ) : (
        <Button className="flex-1 sm:flex-none" onClick={() => setPosition((value) => value + 1)}>
          Next <ArrowRight />
        </Button>
      )}
    </>
  );

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">Practice session</p>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            Question {position + 1} of {questions.length}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="muted">{formatDuration(elapsed)}</Badge>
          <Badge variant="primary">{answered} answered</Badge>
        </div>
      </header>

      <Progress value={((position + 1) / questions.length) * 100} />

      <div className="grid gap-5 lg:grid-cols-[1fr_220px]">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <Badge variant="muted">{splitTopicLabel(current.categoryName).topicName}</Badge>
              <Badge variant="outline">{current.difficulty}</Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-5">
            <p className="text-base font-medium leading-relaxed">{current.prompt}</p>
            <div className="grid gap-2">
              {current.options.map((option, index) => {
                const chosen = answers[current.id] === index;
                const isAnswer = index === current.correctOption;
                return (
                  <button
                    key={index}
                    type="button"
                    onClick={() => setAnswers((prev) => ({ ...prev, [current.id]: index }))}
                    className={cn(
                      "flex items-start gap-2.5 rounded-lg border px-3 py-3 text-left text-sm transition-colors sm:items-center sm:gap-3 sm:px-4",
                      chosen ? "border-primary bg-primary-soft text-primary" : "border-border hover:bg-muted",
                      chosen && isAnswer && "border-success bg-success-soft text-success",
                      chosen && !isAnswer && "border-destructive bg-destructive-soft text-destructive",
                      !chosen && isAnswer && answers[current.id] !== undefined && "border-success/50",
                    )}
                  >
                    <span className="grid size-6 shrink-0 place-items-center rounded-full border border-current text-[11px] font-semibold">
                      {String.fromCharCode(65 + index)}
                    </span>
                    <span className="flex-1">{option}</span>
                    {isAnswer && answers[current.id] !== undefined && <Check className="size-4" />}
                  </button>
                );
              })}
            </div>
            {answers[current.id] !== undefined && (
              <div className="flex gap-3 rounded-lg bg-muted p-4 text-sm">
                <CircleHelp className="mt-0.5 size-4 shrink-0 text-primary" />
                <p className="text-muted-foreground">
                  <span className="font-medium text-foreground">Concept:</span>{" "}
                  {current.concept} · {current.type} question
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="hidden h-fit lg:block">
          <CardHeader>
            <CardTitle className="text-sm">Question palette</CardTitle>
          </CardHeader>
          <CardContent>{palette}</CardContent>
        </Card>
      </div>

      <div className="flex gap-2 sm:hidden">{navigation}</div>

      <details className="rounded-lg border border-border bg-card p-3 sm:hidden">
        <summary className="cursor-pointer text-sm font-medium">
          Question list ({questions.length})
        </summary>
        <div className="mt-3 max-h-64 overflow-y-auto">{palette}</div>
      </details>

      <div className="hidden flex-wrap items-center justify-between gap-3 sm:flex">{navigation}</div>
    </div>
  );
}
