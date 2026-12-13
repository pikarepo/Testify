import { Ionicons } from '@expo/vector-icons';
import type {
  DifficultyModeValue,
  PracticeInput,
  PracticeQuestion,
  PracticeResult,
  QuestionKindValue,
} from 'app-frontend';
import { useQuizBlueprint, useStartPractice } from 'app-frontend';
import type { Id } from 'app-shared';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { ProgressBar, toneForPercentage } from '@/components/ui/progress';
import { Screen, ScreenHeader } from '@/components/ui/screen';
import { Skeleton } from '@/components/ui/skeleton';
import { AppText } from '@/components/ui/text';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { useWorkspaceScope } from '@/hooks/use-workspace-scope';
import { formatPercent } from '@/lib/format';

const COUNTS = [10, 20, 30];
const KINDS: Array<{ value: QuestionKindValue; label: string }> = [
  { value: 'mcq', label: 'MCQ' },
  { value: 'short_answer', label: 'Short' },
  { value: 'long_answer', label: 'Long' },
];
const DIFFICULTIES: Array<{ value: DifficultyModeValue; label: string }> = [
  { value: 'mixed', label: 'Mixed' },
  { value: 'easy', label: 'Easy' },
  { value: 'moderate', label: 'Moderate' },
  { value: 'difficult', label: 'Hard' },
];

type Step = 'setup' | 'session' | 'done';
type Verdict = 'correct' | 'wrong';

function isWritten(question: PracticeQuestion): boolean {
  return question.questionKind !== 'mcq';
}

function OptionRow({
  label,
  index,
  state,
  onPress,
  disabled,
}: {
  label: string;
  index: number;
  state: 'idle' | 'selected' | 'correct' | 'wrong';
  onPress: () => void;
  disabled: boolean;
}) {
  const colors = useThemeColors();
  const border =
    state === 'correct'
      ? 'border-success bg-success-soft'
      : state === 'wrong'
        ? 'border-destructive bg-destructive-soft'
        : state === 'selected'
          ? 'border-primary bg-primary-soft'
          : 'border-border bg-surface';

  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected: state === 'selected' || state === 'correct' }}
      disabled={disabled}
      onPress={onPress}
      className={`min-h-14 flex-row items-center gap-3 rounded-xl border px-3 py-3 active:opacity-80 ${border}`}
    >
      <View
        className={`h-7 w-7 items-center justify-center rounded-full ${
          state === 'correct'
            ? 'bg-success'
            : state === 'wrong'
              ? 'bg-destructive'
              : state === 'selected'
                ? 'bg-primary'
                : 'bg-surface-muted'
        }`}
      >
        {state === 'correct' ? (
          <Ionicons name="checkmark" size={16} color={colors.primaryForeground} />
        ) : state === 'wrong' ? (
          <Ionicons name="close" size={16} color={colors.primaryForeground} />
        ) : (
          <AppText
            className={`text-xs font-semibold ${
              state === 'selected' ? 'text-primary-foreground' : 'text-muted-foreground'
            }`}
          >
            {String.fromCharCode(65 + index)}
          </AppText>
        )}
      </View>
      <AppText className="flex-1 text-sm leading-5" style={{ color: colors.foreground }}>
        {label}
      </AppText>
    </Pressable>
  );
}

function SetupPanel({
  onStarted,
  initialSubjectId,
}: {
  onStarted: (result: PracticeResult) => void;
  initialSubjectId?: Id;
}) {
  const colors = useThemeColors();
  const { currentMidtermId, currentMidtermName } = useWorkspaceScope();

  const [subjectId, setSubjectId] = useState(initialSubjectId ?? '');
  const [chapterId, setChapterId] = useState('');
  const [topicIds, setTopicIds] = useState<string[]>([]);
  const [count, setCount] = useState(10);
  const [kinds, setKinds] = useState<QuestionKindValue[]>([]);
  const [difficulty, setDifficulty] = useState<DifficultyModeValue>('mixed');

  const blueprint = useQuizBlueprint({
    subjectId: subjectId || undefined,
    chapterId: chapterId || undefined,
    midtermId: currentMidtermId || undefined,
    questionKinds: kinds.length ? kinds : undefined,
    difficultyMode: difficulty,
  });

  const start = useStartPractice();

  const subjects = blueprint.data?.subjects ?? [];
  const chapters = blueprint.data?.chapters ?? [];
  const topics = blueprint.data?.categories ?? [];

  const toggleTopic = (id: Id) => {
    setTopicIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  };

  const toggleKind = (kind: QuestionKindValue) => {
    setKinds((current) =>
      current.includes(kind) ? current.filter((item) => item !== kind) : [...current, kind],
    );
  };

  const begin = () => {
    const input: PracticeInput = {
      count,
      subjectId: subjectId || undefined,
      chapterId: chapterId || undefined,
      categoryIds: topicIds.length ? topicIds : undefined,
      midtermId: currentMidtermId || undefined,
      questionKinds: kinds.length ? kinds : undefined,
      difficultyMode: difficulty,
    };
    start.mutate(input, {
      onSuccess: (result) => onStarted(result),
    });
  };

  const error = start.error instanceof Error ? start.error.message : '';
  const canStart = count > 0 && (subjectId || topicIds.length > 0) && !start.isPending;

  return (
    <>
      <ScreenHeader
        title="Practice"
        subtitle={`Untimed · instant feedback · ${currentMidtermName}`}
      />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerClassName="gap-3 px-4 pb-36 pt-1"
        keyboardShouldPersistTaps="handled"
      >
        <Card className="p-4">
          <AppText variant="label">Subject</AppText>
          {blueprint.isLoading ? (
            <Skeleton className="mt-2 h-11" />
          ) : subjects.length === 0 ? (
            <EmptyState
              icon={<Ionicons name="book-outline" size={20} color={colors.mutedForeground} />}
              title="No subjects available"
              description="Your class has no published subjects yet."
            />
          ) : (
            <View className="mt-2 flex-row flex-wrap gap-2">
              {subjects.map((subject) => (
                <Chip
                  key={subject.id}
                  label={subject.name}
                  selected={subjectId === subject.id}
                  onPress={() => {
                    setSubjectId(subject.id === subjectId ? '' : subject.id);
                    setChapterId('');
                    setTopicIds([]);
                  }}
                />
              ))}
            </View>
          )}
        </Card>

        {subjectId && chapters.length > 0 ? (
          <Card className="p-4">
            <AppText variant="label">Chapter</AppText>
            <View className="mt-2 flex-row flex-wrap gap-2">
              {chapters.map((chapter) => (
                <Chip
                  key={chapter.id}
                  label={chapter.title}
                  selected={chapterId === chapter.id}
                  onPress={() => {
                    setChapterId(chapter.id === chapterId ? '' : chapter.id);
                    setTopicIds([]);
                  }}
                />
              ))}
            </View>
          </Card>
        ) : null}

        {topics.length > 0 ? (
          <Card className="p-4">
            <View className="flex-row items-center justify-between">
              <AppText variant="label">Focus topics</AppText>
              {topicIds.length > 0 ? (
                <AppText
                  className="text-xs font-semibold text-primary"
                  onPress={() => setTopicIds([])}
                  suppressHighlighting
                >
                  Clear
                </AppText>
              ) : (
                <AppText variant="caption">All topics</AppText>
              )}
            </View>
            <View className="mt-2 flex-row flex-wrap gap-2">
              {topics.map((topic) => (
                <Chip
                  key={topic.id}
                  label={`${topic.name} · ${topic.questionCount}`}
                  selected={topicIds.includes(topic.id)}
                  onPress={() => toggleTopic(topic.id)}
                />
              ))}
            </View>
          </Card>
        ) : null}

        <Card className="p-4">
          <AppText variant="label">Questions</AppText>
          <View className="mt-2 flex-row gap-2">
            {COUNTS.map((value) => (
              <Chip
                key={value}
                label={String(value)}
                selected={count === value}
                onPress={() => setCount(value)}
                className="flex-1"
              />
            ))}
          </View>

          <AppText variant="label" className="mt-4">
            Answer format
          </AppText>
          <View className="mt-2 flex-row flex-wrap gap-2">
            {KINDS.map((kind) => (
              <Chip
                key={kind.value}
                label={kind.label}
                selected={kinds.includes(kind.value)}
                onPress={() => toggleKind(kind.value)}
              />
            ))}
          </View>

          <AppText variant="label" className="mt-4">
            Difficulty
          </AppText>
          <View className="mt-2 flex-row flex-wrap gap-2">
            {DIFFICULTIES.map((item) => (
              <Chip
                key={item.value}
                label={item.label}
                selected={difficulty === item.value}
                onPress={() => setDifficulty(item.value)}
              />
            ))}
          </View>
        </Card>

        {error ? (
          <AppText className="rounded-xl bg-destructive-soft px-3 py-2 text-xs text-destructive">
            {error}
          </AppText>
        ) : null}
      </ScrollView>

      <View className="absolute bottom-0 left-0 right-0 border-t border-border bg-background/95 px-4 pb-6 pt-3">
        <Button
          label={start.isPending ? 'Preparing…' : 'Start practice'}
          size="lg"
          fullWidth
          loading={start.isPending}
          disabled={!canStart}
          onPress={begin}
          icon={<Ionicons name="flash" size={16} color={colors.primaryForeground} />}
        />
        {!subjectId && !topicIds.length ? (
          <AppText variant="caption" className="mt-2 text-center">
            Pick a subject to begin.
          </AppText>
        ) : null}
      </View>
    </>
  );
}

function SessionPanel({
  result,
  onFinish,
  onExit,
}: {
  result: PracticeResult;
  onFinish: (score: { correct: number; total: number }) => void;
  onExit: () => void;
}) {
  const colors = useThemeColors();
  const questions = result.questions;
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<Record<string, number>>({});
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [verdicts, setVerdicts] = useState<Record<string, Verdict>>({});

  const current = questions[index];
  const answered = Boolean(verdicts[current?.id ?? '']);

  const score = useMemo(
    () => Object.values(verdicts).filter((value) => value === 'correct').length,
    [verdicts],
  );

  if (!current) {
    return (
      <Screen>
        <ScreenHeader title="Practice" />
        <EmptyState
          title="This set is empty"
          description="Try a different subject or chapter."
          action={<Button label="Change filters" onPress={onExit} />}
        />
      </Screen>
    );
  }

  const written = isWritten(current);
  const isRevealed = Boolean(revealed[current.id]);

  const choose = (optionIndex: number) => {
    if (answered) return;
    setSelected((prev) => ({ ...prev, [current.id]: optionIndex }));
    setVerdicts((prev) => ({
      ...prev,
      [current.id]: optionIndex === current.correctOption ? 'correct' : 'wrong',
    }));
  };

  const judge = (correct: boolean) => {
    setVerdicts((prev) => ({ ...prev, [current.id]: correct ? 'correct' : 'wrong' }));
  };

  const next = () => {
    if (index + 1 >= questions.length) {
      onFinish({ correct: score, total: questions.length });
      return;
    }
    setIndex(index + 1);
  };

  return (
    <Screen>
      <View className="flex-row items-center justify-between px-4 pb-2 pt-2">
        <View className="flex-1">
          <AppText variant="caption">
            Question {index + 1} of {questions.length}
          </AppText>
          <View className="mt-1.5">
            <ProgressBar value={((index + 1) / questions.length) * 100} />
          </View>
        </View>
        <Pressable
          onPress={onExit}
          accessibilityRole="button"
          accessibilityLabel="End practice"
          className="ml-4 h-11 w-11 items-center justify-center rounded-full active:bg-surface-muted"
        >
          <Ionicons name="close" size={20} color={colors.mutedForeground} />
        </Pressable>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerClassName="gap-3 px-4 pb-32 pt-2"
        keyboardShouldPersistTaps="handled"
      >
        <View className="flex-row flex-wrap items-center gap-2">
          <Badge label={current.difficulty} tone="neutral" />
          <Badge
            label={
              current.questionKind === 'mcq'
                ? 'MCQ'
                : current.questionKind === 'short_answer'
                  ? 'Short answer'
                  : 'Long answer'
            }
            tone="primary"
          />
          {current.categoryName ? <Badge label={current.categoryName} tone="neutral" /> : null}
        </View>

        <AppText className="text-lg font-medium leading-7">{current.prompt}</AppText>

        {written ? (
          <>
            <TextInput
              multiline
              value={texts[current.id] ?? ''}
              onChangeText={(text) => setTexts((prev) => ({ ...prev, [current.id]: text }))}
              placeholder="Write your answer…"
              placeholderTextColor={colors.mutedForeground}
              editable={!answered}
              className="min-h-28 rounded-xl border border-border bg-surface p-3 text-base text-foreground"
              textAlignVertical="top"
            />
            {!isRevealed ? (
              <Button
                label="Show model answer"
                variant="secondary"
                onPress={() => setRevealed((prev) => ({ ...prev, [current.id]: true }))}
              />
            ) : (
              <Card className="bg-surface-muted p-4">
                <AppText variant="label">Model answer</AppText>
                <AppText className="mt-1.5 text-sm leading-6">
                  {current.expectedAnswer ?? current.answerHint ?? 'No model answer recorded.'}
                </AppText>
              </Card>
            )}
            {isRevealed && !answered ? (
              <View className="flex-row gap-2">
                <Button
                  label="I got it right"
                  variant="secondary"
                  className="flex-1"
                  onPress={() => judge(true)}
                  icon={<Ionicons name="checkmark" size={16} color={colors.success} />}
                />
                <Button
                  label="I missed it"
                  variant="secondary"
                  className="flex-1"
                  onPress={() => judge(false)}
                  icon={<Ionicons name="close" size={16} color={colors.destructive} />}
                />
              </View>
            ) : null}
          </>
        ) : (
          <View className="gap-2">
            {current.options.map((option, optionIndex) => {
              const isSelected = selected[current.id] === optionIndex;
              let state: 'idle' | 'selected' | 'correct' | 'wrong' = 'idle';
              if (answered) {
                if (optionIndex === current.correctOption) state = 'correct';
                else if (isSelected) state = 'wrong';
              } else if (isSelected) {
                state = 'selected';
              }
              return (
                <OptionRow
                  key={`${current.id}-${option}`}
                  label={option}
                  index={optionIndex}
                  state={state}
                  disabled={answered}
                  onPress={() => choose(optionIndex)}
                />
              );
            })}
          </View>
        )}

        {answered ? (
          <Card
            className={
              verdicts[current.id] === 'correct'
                ? 'border-success/40 bg-success-soft p-4'
                : 'border-destructive/40 bg-destructive-soft p-4'
            }
          >
            <AppText
              className={
                verdicts[current.id] === 'correct'
                  ? 'text-sm font-semibold text-success'
                  : 'text-sm font-semibold text-destructive'
              }
            >
              {verdicts[current.id] === 'correct' ? 'Correct' : 'Not quite'}
            </AppText>
            {current.expectedAnswer ? (
              <AppText className="mt-1 text-sm leading-6">{current.expectedAnswer}</AppText>
            ) : null}
          </Card>
        ) : null}
      </ScrollView>

      <View className="absolute bottom-0 left-0 right-0 border-t border-border bg-background/95 px-4 pb-6 pt-3">
        <Button
          label={index + 1 >= questions.length ? 'Finish practice' : 'Next question'}
          size="lg"
          fullWidth
          disabled={!answered}
          onPress={next}
          icon={<Ionicons name="arrow-forward" size={16} color={colors.primaryForeground} />}
        />
      </View>
    </Screen>
  );
}

function SummaryPanel({
  score,
  onRestart,
}: {
  score: { correct: number; total: number };
  onRestart: () => void;
}) {
  const colors = useThemeColors();
  const percentage = score.total > 0 ? (score.correct / score.total) * 100 : 0;
  const tone = toneForPercentage(percentage);

  return (
    <Screen>
      <ScreenHeader title="Practice complete" />
      <ScrollView contentContainerClassName="gap-3 px-4 pb-28 pt-2">
        <Card className="items-center p-6">
          <View className="h-16 w-16 items-center justify-center rounded-full bg-primary-soft">
            <Ionicons
              name={percentage >= 50 ? 'trophy' : 'refresh'}
              size={28}
              color={colors.primary}
            />
          </View>
          <AppText className="mt-3 text-3xl font-semibold">{formatPercent(percentage)}</AppText>
          <AppText variant="caption" className="mt-1">
            {score.correct} of {score.total} correct
          </AppText>
          <View className="mt-4 w-full">
            <ProgressBar value={percentage} tone={tone} />
          </View>
        </Card>

        <Button
          label="Practice again"
          size="lg"
          fullWidth
          onPress={onRestart}
          icon={<Ionicons name="refresh" size={16} color={colors.primaryForeground} />}
        />
      </ScrollView>
    </Screen>
  );
}

export function PracticeScreen({ initialSubjectId }: { initialSubjectId?: Id }) {
  const [step, setStep] = useState<Step>('setup');
  const [result, setResult] = useState<PracticeResult | null>(null);
  const [score, setScore] = useState({ correct: 0, total: 0 });

  const restart = () => {
    setResult(null);
    setStep('setup');
  };

  if (step === 'session' && result) {
    return (
      <SessionPanel
        result={result}
        onExit={restart}
        onFinish={(next) => {
          setScore(next);
          setStep('done');
        }}
      />
    );
  }

  if (step === 'done') {
    return <SummaryPanel score={score} onRestart={restart} />;
  }

  return (
    <Screen>
      <SetupPanel
        initialSubjectId={initialSubjectId}
        onStarted={(next) => {
          setResult(next);
          setStep('session');
        }}
      />
    </Screen>
  );
}
