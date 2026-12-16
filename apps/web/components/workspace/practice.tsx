'use client';

import { type PracticeQuestion, type QuestionTypeFilter, usePractice } from 'app-frontend';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleHelp,
  Eye,
  Inbox,
  RotateCcw,
  Target,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { focusRing, StatusPill } from '@/components/workspace/primitives';
import { useStudentBlueprint } from '@/lib/student/hooks';
import { groupTopicsByChapter, QUESTION_KIND_LABELS, type QuestionKindFilter } from '@/lib/topics';
import { cn } from '@/lib/utils';
import { QuestionFilters } from './question-filters';
import { useWorkspaceScope } from './scope';
import { ALL_CHAPTERS, resolveChapterId, SubjectChapterPicker } from './subject-chapter-picker';
import { AccessGate, CollapsiblePanel, Empty, Kpi, KpiRow, Panel, WorkspacePage } from './ui';

type Step = 'setup' | 'quiz' | 'result';
const LENGTHS = [10, 20, 30, 50, 100];
const PALETTE_PAGE = 30;

function kindOf(question: PracticeQuestion): QuestionKindFilter {
  return question.questionKind === 'short_answer' || question.questionKind === 'long_answer'
    ? question.questionKind
    : 'mcq';
}

export function PracticePage() {
  const { access, currentMidtermId, currentMidtermName, needsClass } = useWorkspaceScope();
  const [step, setStep] = useState<Step>('setup');
  const [subjectIds, setSubjectIds] = useState<string[]>([]);
  const [chapterId, setChapterId] = useState('');
  const [topicIds, setTopicIds] = useState<string[]>([]);
  const [count, setCount] = useState(10);
  const [kinds, setKinds] = useState<QuestionKindFilter[]>([]);
  const [questionTypes, setQuestionTypes] = useState<QuestionTypeFilter[]>([]);
  const [difficulty, setDifficulty] = useState<'mixed' | 'easy' | 'moderate' | 'difficult'>(
    'mixed',
  );
  const [request, setRequest] = useState<Parameters<typeof usePractice>[0] | null>(null);

  const resolvedChapterId = resolveChapterId(chapterId);

  const { data: blueprint, isLoading: topicsLoading } = useStudentBlueprint({
    subjectId: subjectIds[0] || undefined,
    chapterId: resolvedChapterId,
    midtermId: currentMidtermId || undefined,
    questionKinds: kinds.length ? kinds : undefined,
    types: questionTypes.length ? questionTypes : undefined,
    difficultyMode: difficulty,
  });
  const practice = usePractice(request ?? { count: 0 });

  const [questions, setQuestions] = useState<PracticeQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [position, setPosition] = useState(0);
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const subjectCsv = params.get('subjectId');
    const chapter = params.get('chapterId');
    const topic = params.get('topic');
    queueMicrotask(() => {
      if (subjectCsv) setSubjectIds(subjectCsv.split(',').filter(Boolean));
      if (chapter) setChapterId(chapter);
      if (topic) setTopicIds(topic.split(',').filter(Boolean));
    });
  }, []);

  useEffect(() => {
    if (!practice.data || !request) return;
    const next = practice.data.questions ?? [];
    queueMicrotask(() => {
      setQuestions(next);
      setAnswers({});
      setTexts({});
      setRevealed({});
      setPosition(0);
      setRequest(null);
      setStep(next.length ? 'quiz' : 'result');
    });
  }, [practice.data, request]);

  const current = questions[position];
  const isWritten = (question: PracticeQuestion) => kindOf(question) !== 'mcq';
  const isAnswered = (question: PracticeQuestion) =>
    isWritten(question) ? Boolean((texts[question.id] ?? '').trim()) : answers[question.id] != null;
  const answered = questions.filter(isAnswered).length;
  const scorable = questions.filter((question) => !isWritten(question));
  const correct = scorable.filter(
    (question) => answers[question.id] === question.correctOption,
  ).length;

  function reset() {
    setStep('setup');
    setQuestions([]);
    setAnswers({});
    setTexts({});
    setRevealed({});
    setPosition(0);
    setRequest(null);
  }

  if (access.loading) {
    return (
      <WorkspacePage
        icon={Target}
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
        description="Verify your class enrollment code to practise with your class question bank."
        action="class"
      />
    );
  }

  if (step === 'setup') {
    const subjects = blueprint?.subjects ?? [];
    const chapters = blueprint?.chapters ?? [];
    const categories = blueprint?.categories ?? [];
    const selectedSubjectId = subjectIds[0] ?? '';
    const hasScope = Boolean(selectedSubjectId && chapterId);
    const subjectLabel =
      subjects.find((subject) => subject.id === selectedSubjectId)?.name ?? 'Not selected';
    const chapterLabel =
      chapterId === ALL_CHAPTERS
        ? 'All chapters'
        : (chapters.find((chapter) => chapter.id === chapterId)?.title ?? 'Not selected');
    const formatLabel = kinds.length
      ? kinds.map((kind) => QUESTION_KIND_LABELS[kind]).join(', ')
      : 'All formats';
    const styleLabel = questionTypes.length ? questionTypes.join(', ') : 'All styles';
    const topicLabel = !hasScope
      ? 'Pick subject & chapter'
      : topicIds.length
        ? `${topicIds.length} selected`
        : 'All topics';

    return (
      <WorkspacePage
        icon={Target}
        title="Practice"
        description="Untimed. Answers are revealed as you go, with the correct option and concept."
        meta={<StatusPill tone="primary">Practice mode · untimed</StatusPill>}
      >
        <div className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
          <div className="app-stack min-w-0">
            <Panel
              title="How many questions?"
              description="Choose the length that fits your session."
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
                    <span className="t-meta leading-none opacity-70">questions</span>
                  </button>
                ))}
              </div>
            </Panel>

            <SubjectChapterPicker
              subjects={subjects}
              chapters={chapters}
              subjectId={selectedSubjectId}
              chapterId={chapterId}
              loading={topicsLoading}
              onSubjectChange={(nextSubjectId) => {
                setSubjectIds(nextSubjectId ? [nextSubjectId] : []);
                setChapterId('');
                setTopicIds([]);
              }}
              onChapterChange={(nextChapterId) => {
                setChapterId(nextChapterId);
                setTopicIds([]);
              }}
            />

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
              ) : topicsLoading ? (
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
            title="Ready to start?"
            description="Check your choices before the questions load."
            className="xl:sticky xl:top-6"
          >
            <div className="grid grid-cols-2 gap-2">
              {[
                { label: 'Questions', value: String(count) },
                { label: 'Subject', value: subjectLabel },
                { label: 'Chapter', value: chapterLabel },
                { label: 'Topics', value: topicLabel },
              ].map((item) => (
                <div
                  key={item.label}
                  className="min-w-0 rounded-lg border border-border bg-surface-muted p-3"
                >
                  <p className="t-label truncate">{item.label}</p>
                  <p className="t-body mt-1 truncate font-semibold">{item.value}</p>
                </div>
              ))}
            </div>
            <div className="mt-2 rounded-xl border border-border/60 bg-surface-muted p-3">
              <p className="t-label">Answer formats</p>
              <p className="t-body mt-1 font-medium">{formatLabel}</p>
              <p className="t-meta mt-1 text-muted-foreground">{styleLabel}</p>
            </div>
            {practice.isError && (
              <p className="t-meta mt-3 rounded-xl bg-destructive-soft px-2.5 py-1.5 text-destructive">
                {practice.error instanceof Error
                  ? practice.error.message
                  : 'Could not load a practice set.'}
              </p>
            )}
            {!hasScope && (
              <p className="t-meta mt-3 rounded-xl border border-dashed border-border/60 bg-surface-muted px-3 py-2 text-muted-foreground">
                Choose a subject and chapter to start.
              </p>
            )}
            <Button
              size="lg"
              className={cn(focusRing, 'mt-4 w-full')}
              disabled={!hasScope || practice.isFetching}
              onClick={() => {
                // A failed query keeps its cache entry; retry it explicitly.
                if (practice.isError) {
                  void practice.refetch();
                  return;
                }
                setRequest({
                  count,
                  subjectId: subjectIds[0] || undefined,
                  chapterId: resolvedChapterId,
                  topicIds: topicIds.length ? topicIds : undefined,
                  categoryIds: topicIds.length ? topicIds : undefined,
                  midtermId: currentMidtermId || undefined,
                  questionKinds: kinds.length ? kinds : undefined,
                  types: questionTypes.length ? questionTypes : undefined,
                  difficultyMode: difficulty,
                });
              }}
            >
              {practice.isFetching ? 'Preparing…' : 'Start practice'}
              <ArrowRight aria-hidden />
            </Button>
            <p className="t-meta mt-3 text-muted-foreground">
              {currentMidtermName}. MCQs are scored instantly; written answers are for self-review.
            </p>
          </Panel>
        </div>
      </WorkspacePage>
    );
  }

  if (step === 'result') {
    const percentage = scorable.length ? Math.round((correct / scorable.length) * 100) : 0;
    return (
      <WorkspacePage
        icon={Target}
        title="Practice complete"
        description={`${correct} of ${scorable.length} MCQs correct.`}
        meta={
          <StatusPill tone={percentage >= 70 ? 'success' : 'warning'}>
            {percentage >= 70 ? 'Nice work' : 'Keep going'}
          </StatusPill>
        }
        actions={
          <Button
            variant="outline"
            className="h-9 min-h-11 sm:min-h-9 text-fluid-2xs"
            onClick={reset}
          >
            <RotateCcw aria-hidden /> New set
          </Button>
        }
      >
        <KpiRow>
          <Kpi label="Accuracy" value={`${percentage}%`} icon={Target} />
          <Kpi
            label="Correct"
            value={`${correct}/${scorable.length}`}
            icon={Check}
            tone="success"
          />
          <Kpi
            label="Written"
            value={questions.length - scorable.length}
            icon={Inbox}
            tone="muted"
          />
          <Kpi label="Questions" value={questions.length} icon={Inbox} tone="primary" />
        </KpiRow>

        <Panel
          title="Review"
          description="Correct answers and your responses."
          count={questions.length}
          flush
        >
          {questions.length === 0 ? (
            <div className="card-body">
              <Empty
                icon={Inbox}
                title="No questions in this set."
                description="Try a broader topic or another answer format."
                action={
                  <Button className="h-9 min-h-11 sm:min-h-9 text-fluid-2xs" onClick={reset}>
                    Adjust setup
                  </Button>
                }
              />
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {questions.map((question, index) => {
                const written = isWritten(question);
                const chosen = answers[question.id];
                const right = chosen === question.correctOption;
                let statusLabel = '';
                if (!written) {
                  statusLabel = right ? 'Correct' : 'Wrong';
                }
                return (
                  <li key={question.id} className="list-row">
                    <div className="flex min-w-0 items-start justify-between gap-2">
                      <p className="t-body min-w-0 flex-1 font-medium">
                        <span className="mr-1.5 tabular-nums text-muted-foreground">
                          {index + 1}.
                        </span>
                        {question.prompt}
                      </p>
                      <span
                        className={cn(
                          'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-fluid-2xs font-medium',
                          written
                            ? 'bg-muted text-muted-foreground'
                            : right
                              ? 'bg-success-soft text-success'
                              : 'bg-destructive-soft text-destructive',
                        )}
                      >
                        {written ? (
                          'Review'
                        ) : right ? (
                          <Check className="size-3" />
                        ) : (
                          <X className="size-3" />
                        )}
                        {statusLabel}
                      </span>
                    </div>
                    <p className="t-meta mt-1 rounded-lg border border-border bg-surface-muted px-2 py-1.5 break-words">
                      <span className="font-semibold text-foreground">Your answer: </span>
                      {written
                        ? texts[question.id]?.trim() || 'No answer provided'
                        : chosen == null
                          ? 'No answer'
                          : `${String.fromCharCode(65 + chosen)}. ${question.options[chosen] ?? ''}`}
                    </p>
                    <p className="t-meta mt-1 break-words text-muted-foreground">
                      <span className="font-semibold text-foreground">Expected: </span>
                      {written
                        ? question.expectedAnswer || 'No reference answer supplied.'
                        : `${String.fromCharCode(65 + question.correctOption)}. ${
                            question.options[question.correctOption] ?? 'No option supplied'
                          }`}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </WorkspacePage>
    );
  }

  if (!current) {
    return (
      <WorkspacePage icon={Target} title="Practice">
        <Panel title="Nothing to practise">
          <Empty
            icon={Inbox}
            title="No questions in this set."
            description="The selected filters returned no questions."
            action={
              <Button className="h-9 min-h-11 sm:min-h-9 text-fluid-2xs" onClick={reset}>
                Adjust setup
              </Button>
            }
          />
        </Panel>
      </WorkspacePage>
    );
  }

  const written = isWritten(current);
  const chosen = answers[current.id];
  const isRevealed = Boolean(revealed[current.id]);
  const last = position === questions.length - 1;
  const paletteStart = Math.floor(position / PALETTE_PAGE) * PALETTE_PAGE;

  return (
    <WorkspacePage
      icon={Target}
      title={`Question ${position + 1} of ${questions.length}`}
      description="Practice mode · answers revealed on request."
      meta={<span>{answered} answered</span>}
      actions={
        <Button
          variant="outline"
          size="sm"
          className="h-9 min-h-9 px-2.5 text-fluid-2xs sm:px-3"
          onClick={() => setStep('result')}
        >
          <span className="sm:hidden">Finish</span>
          <span className="hidden sm:inline">Finish set</span>
        </Button>
      }
    >
      <div className="grid min-w-0 items-start gap-3.5 lg:grid-cols-[minmax(0,1fr)_minmax(0,15rem)]">
        <div ref={stageRef} className="min-w-0 scroll-mt-20">
          <Panel className="overflow-hidden border-border/60 shadow-card" flush>
            <div className="relative">
              <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-primary/8 via-primary/3 to-transparent" />
              <div className="relative border-b border-border/50 px-4 py-3 sm:px-5 sm:py-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2 text-sm font-medium">
                    <span className="size-2 rounded-full bg-destructive/70" />
                    <span className="size-2 rounded-full bg-warning" />
                    <span className="size-2 rounded-full bg-success" />
                    <span className="ml-2 truncate text-muted-foreground sm:ml-3">
                      Practice session
                    </span>
                  </div>
                  <Badge variant="success">Instant feedback</Badge>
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
                        {current.concept || 'Practice question'}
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
                      {written ? (
                        <textarea
                          value={texts[current.id] ?? ''}
                          onChange={(event) =>
                            setTexts((prev) => ({ ...prev, [current.id]: event.target.value }))
                          }
                          rows={4}
                          placeholder="Write your answer…"
                          className="w-full rounded-xl border border-input bg-surface p-3 text-fluid-sm shadow-2xs transition-[color,background-color,border-color,box-shadow] duration-200 ease-out outline-none focus-visible:border-primary/60 focus-visible:ring-2 focus-visible:ring-ring/20"
                        />
                      ) : (
                        current.options.map((option, index) => {
                          const selected = chosen === index;
                          const correctOption = index === current.correctOption;
                          const showCorrect = isRevealed && correctOption;
                          const showWrong = isRevealed && selected && !correctOption;
                          return (
                            <button
                              key={`${current.id}-${option}`}
                              type="button"
                              onClick={() =>
                                setAnswers((prev) => ({ ...prev, [current.id]: index }))
                              }
                              aria-pressed={selected}
                              className={cn(
                                'group flex w-full min-w-0 items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-sm transition-[color,background-color,border-color,box-shadow,transform] duration-200 ease-out active:scale-[0.995] motion-reduce:transform-none',
                                showCorrect
                                  ? 'border-success/40 bg-success-soft/80 text-success shadow-2xs'
                                  : showWrong
                                    ? 'border-destructive/40 bg-destructive-soft/80 text-destructive shadow-2xs'
                                    : selected
                                      ? 'border-primary/30 bg-primary-soft/70 text-primary shadow-2xs'
                                      : 'border-border/60 bg-surface hover:border-primary/30 hover:bg-primary-soft/30',
                              )}
                            >
                              <span
                                className={cn(
                                  'grid size-5 shrink-0 place-items-center rounded-full border text-[10px] font-semibold transition-colors duration-200',
                                  showCorrect
                                    ? 'border-success/50 bg-success text-white'
                                    : showWrong
                                      ? 'border-destructive/50 bg-destructive text-white'
                                      : selected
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
                              {(showCorrect || showWrong) && (
                                <span className="ml-auto shrink-0">
                                  {showCorrect ? (
                                    <Check className="size-4" aria-hidden />
                                  ) : (
                                    <X className="size-4" aria-hidden />
                                  )}
                                </span>
                              )}
                            </button>
                          );
                        })
                      )}
                    </div>

                    <AnimatePresence initial={false}>
                      {isRevealed && (
                        <motion.div
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -4 }}
                          transition={{ duration: 0.2, ease: 'easeOut' }}
                          className="mt-4 flex items-start gap-2 rounded-xl border border-border/60 bg-muted/50 p-3 text-xs text-muted-foreground"
                        >
                          <CircleHelp className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                          <div className="min-w-0">
                            <p className="break-words">
                              <span className="font-semibold text-foreground">
                                {written ? 'Reference answer: ' : 'Correct answer: '}
                              </span>
                              {written
                                ? current.expectedAnswer || 'No reference answer supplied.'
                                : `${String.fromCharCode(65 + current.correctOption)}. ${
                                    current.options[current.correctOption] ?? ''
                                  }`}
                            </p>
                            {current.answerHint && (
                              <p className="mt-1 break-words">Hint: {current.answerHint}</p>
                            )}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <div className="mt-5 flex items-center gap-2 border-t border-border/50 pt-4">
                      <Button
                        variant="outline"
                        size="icon-sm"
                        disabled={position === 0}
                        onClick={() => setPosition((value) => Math.max(0, value - 1))}
                        aria-label="Previous question"
                      >
                        <ArrowLeft aria-hidden />
                      </Button>
                      <Button
                        variant="outline"
                        size="icon-sm"
                        onClick={() => setRevealed((prev) => ({ ...prev, [current.id]: true }))}
                        disabled={isRevealed}
                        aria-label="Reveal answer"
                      >
                        <Eye aria-hidden />
                      </Button>
                      <div className="ml-auto flex items-center gap-2">
                        {last ? (
                          <Button
                            className="h-9 min-h-9 text-fluid-2xs"
                            onClick={() => setStep('result')}
                          >
                            Finish <Check aria-hidden />
                          </Button>
                        ) : (
                          <Button
                            className="h-9 min-h-9 text-fluid-2xs"
                            onClick={() =>
                              setPosition((value) => Math.min(questions.length - 1, value + 1))
                            }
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

        <Panel title="Questions" description={`${answered} of ${questions.length} answered`}>
          <div className="grid grid-cols-5 gap-1.5">
            {questions.slice(paletteStart, paletteStart + PALETTE_PAGE).map((question, offset) => {
              const index = paletteStart + offset;
              const active = index === position;
              return (
                <button
                  key={question.id}
                  type="button"
                  onClick={() => setPosition(index)}
                  aria-current={active ? 'step' : undefined}
                  aria-label={`Go to question ${index + 1}`}
                  className={cn(
                    'grid min-h-9 place-items-center rounded-lg border text-fluid-2xs font-semibold tabular-nums transition-colors',
                    active
                      ? 'border-primary bg-primary text-primary-foreground'
                      : isAnswered(question)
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
          <a
            href="/topics"
            className={cn(
              buttonVariants({ variant: 'ghost', size: 'sm' }),
              'mt-2 h-9 min-h-11 sm:min-h-9 w-full text-fluid-2xs',
            )}
          >
            Browse topics
          </a>
        </Panel>
      </div>
    </WorkspacePage>
  );
}
