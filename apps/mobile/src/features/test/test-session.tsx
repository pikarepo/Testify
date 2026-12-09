import { Ionicons } from '@expo/vector-icons';
import type {
  SaveProgressDTO,
  StartedAttempt,
  StartedQuestion,
  SubmitAttemptDTO,
  SubmittedAttempt,
} from 'app-frontend';
import { useAbandonAttempt, useSaveProgress, useSubmitAttempt } from 'app-frontend';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ProgressBar } from '@/components/ui/progress';
import { Screen } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { formatClock } from '@/lib/format';
import { useCountdown } from './use-countdown';

type Answers = Record<string, number | null>;

function isWritten(question: StartedQuestion): boolean {
  return question.questionKind !== 'mcq';
}

export function TestSession({
  attempt,
  onSubmitted,
  onExit,
}: {
  attempt: StartedAttempt;
  onSubmitted: (grade: SubmittedAttempt) => void;
  onExit: () => void;
}) {
  const colors = useThemeColors();
  const questions = attempt.questions;

  const [position, setPosition] = useState(0);
  const [answers, setAnswers] = useState<Answers>(() => {
    const initial: Answers = {};
    for (const draft of attempt.draftAnswers ?? []) {
      initial[draft.questionId] = draft.selectedOption ?? null;
    }
    return initial;
  });
  const [texts, setTexts] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const draft of attempt.draftAnswers ?? []) {
      if (draft.answerText) initial[draft.questionId] = draft.answerText;
    }
    return initial;
  });
  const [timeSpent, setTimeSpent] = useState<Record<string, number>>({});
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');

  const saveProgress = useSaveProgress();
  const submitAttempt = useSubmitAttempt();
  const abandonAttempt = useAbandonAttempt();

  const questionStart = useRef(Date.now());
  const dirty = useRef(false);
  const submitted = useRef(false);

  const { remaining, ready } = useCountdown(true, attempt.expiresAt);

  const current = questions[position];
  const answeredCount = questions.filter((question) =>
    isWritten(question) ? Boolean((texts[question.id] ?? '').trim()) : answers[question.id] != null,
  ).length;

  const answersPayload = useMemo<SubmitAttemptDTO['answers']>(
    () =>
      questions.map((question) => ({
        questionId: question.id,
        selectedOption: answers[question.id] ?? null,
        answerText: texts[question.id]?.trim() || null,
        timeSpentSeconds: timeSpent[question.id] ?? 0,
      })),
    [questions, answers, texts, timeSpent],
  );

  // Autosave a few seconds after the last change.
  const saveRef = useRef(saveProgress.mutate);
  useEffect(() => {
    saveRef.current = saveProgress.mutate;
  }, [saveProgress.mutate]);

  useEffect(() => {
    if (!dirty.current) return;
    const dto: SaveProgressDTO = { answers: answersPayload };
    const id = setTimeout(() => {
      dirty.current = false;
      saveRef.current(
        { attemptId: attempt.id, dto },
        { onSuccess: (saved) => setSavedAt(saved.savedAt) },
      );
    }, 3500);
    return () => clearTimeout(id);
  }, [answersPayload, attempt.id]);

  const submit = async () => {
    if (submitted.current) return;
    submitted.current = true;
    setError('');
    try {
      const grade = await submitAttempt.mutateAsync({
        attemptId: attempt.id,
        dto: { answers: answersPayload },
      });
      onSubmitted(grade);
    } catch (cause) {
      submitted.current = false;
      setError(cause instanceof Error ? cause.message : 'Could not submit this attempt.');
    }
  };

  // Auto-submit when the server-side expiry passes. `submit` is intentionally
  // excluded: it is guarded by `submitted` and re-creating it every render
  // would restart the countdown effect.
  // biome-ignore lint/correctness/useExhaustiveDependencies: submit is guarded by submitted.current
  useEffect(() => {
    if (ready && remaining <= 0 && !submitted.current) void submit();
  }, [ready, remaining]);

  if (!current) {
    return (
      <Screen>
        <View className="flex-1 items-center justify-center px-6">
          <AppText variant="heading">This attempt has no questions</AppText>
          <Button label="Back" className="mt-4" onPress={onExit} />
        </View>
      </Screen>
    );
  }

  const move = (next: number) => {
    const spent = Math.round((Date.now() - questionStart.current) / 1000);
    setTimeSpent((prev) => ({
      ...prev,
      [current.id]: (prev[current.id] ?? 0) + Math.max(0, spent),
    }));
    questionStart.current = Date.now();
    dirty.current = true;
    setPosition(Math.max(0, Math.min(questions.length - 1, next)));
  };

  const lowTime = remaining < 300;
  const written = isWritten(current);

  return (
    <Screen>
      <View className="flex-row items-center justify-between px-4 pb-2 pt-2">
        <View className="flex-row items-center gap-2">
          <View
            className={`flex-row items-center gap-1 rounded-full px-2.5 py-1 ${
              lowTime ? 'bg-destructive-soft' : 'bg-primary-soft'
            }`}
          >
            <Ionicons name="time" size={13} color={lowTime ? colors.destructive : colors.primary} />
            <AppText
              className={`text-xs font-semibold ${lowTime ? 'text-destructive' : 'text-primary'}`}
              style={{ fontVariant: ['tabular-nums'] }}
            >
              {formatClock(remaining)}
            </AppText>
          </View>
          <AppText variant="caption">
            {answeredCount}/{questions.length} answered
          </AppText>
        </View>
        <Pressable
          onPress={() => setConfirming(true)}
          accessibilityRole="button"
          className="h-10 justify-center rounded-full bg-surface-muted px-4 active:opacity-80"
        >
          <AppText className="text-xs font-semibold text-foreground">Submit</AppText>
        </Pressable>
      </View>

      <View className="px-4 pb-2">
        <ProgressBar value={((position + 1) / questions.length) * 100} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerClassName="gap-3 px-4 pb-36 pt-2"
        keyboardShouldPersistTaps="handled"
      >
        {confirming ? (
          <Card className="border-warning/50 bg-warning-soft p-4">
            <AppText variant="heading">Submit this test?</AppText>
            <AppText variant="caption" className="mt-1">
              {answeredCount} of {questions.length} answered. Answers cannot be changed after
              submission.
            </AppText>
            <View className="mt-3 flex-row gap-2">
              <Button
                label={submitAttempt.isPending ? 'Submitting…' : 'Submit now'}
                loading={submitAttempt.isPending}
                onPress={() => void submit()}
              />
              <Button
                label="Keep answering"
                variant="secondary"
                onPress={() => setConfirming(false)}
              />
            </View>
          </Card>
        ) : null}

        <Card className="p-4">
          <View className="flex-row flex-wrap items-center gap-2">
            <AppText variant="caption" className="flex-1">
              Question {position + 1} of {questions.length}
            </AppText>
            <Badge label={current.difficulty} tone="neutral" />
            <Badge label={current.questionKind === 'mcq' ? 'MCQ' : 'Written'} tone="primary" />
          </View>
          <AppText className="mt-3 text-base font-medium leading-6">{current.prompt}</AppText>
        </Card>

        {written ? (
          <TextInput
            multiline
            value={texts[current.id] ?? ''}
            onChangeText={(text) => {
              dirty.current = true;
              setTexts((prev) => ({ ...prev, [current.id]: text }));
            }}
            placeholder="Write your answer…"
            placeholderTextColor={colors.mutedForeground}
            className="min-h-32 rounded-xl border border-border bg-surface p-3 text-base text-foreground"
            textAlignVertical="top"
          />
        ) : (
          <View className="gap-2">
            {current.options.map((option, optionIndex) => {
              const selected = answers[current.id] === optionIndex;
              return (
                <Pressable
                  key={`${current.id}-${option}`}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  onPress={() => {
                    dirty.current = true;
                    setAnswers((prev) => ({ ...prev, [current.id]: optionIndex }));
                  }}
                  className={`min-h-14 flex-row items-center gap-3 rounded-xl border px-3 py-3 active:opacity-80 ${
                    selected ? 'border-primary bg-primary-soft' : 'border-border bg-surface'
                  }`}
                >
                  <View
                    className={`h-7 w-7 items-center justify-center rounded-full ${
                      selected ? 'bg-primary' : 'bg-surface-muted'
                    }`}
                  >
                    <AppText
                      className={`text-xs font-semibold ${
                        selected ? 'text-primary-foreground' : 'text-muted-foreground'
                      }`}
                    >
                      {String.fromCharCode(65 + optionIndex)}
                    </AppText>
                  </View>
                  <AppText className="flex-1 text-sm leading-5">{option}</AppText>
                </Pressable>
              );
            })}
          </View>
        )}

        {error ? (
          <AppText className="rounded-xl bg-destructive-soft px-3 py-2 text-xs text-destructive">
            {error}
          </AppText>
        ) : null}

        {savedAt ? <AppText variant="caption">Draft saved</AppText> : null}

        <Card className="p-3">
          <AppText variant="label">Questions</AppText>
          <View className="mt-2 flex-row flex-wrap gap-1.5">
            {questions.map((question, index) => {
              const done = isWritten(question)
                ? Boolean((texts[question.id] ?? '').trim())
                : answers[question.id] != null;
              return (
                <Pressable
                  key={question.id}
                  onPress={() => move(index)}
                  accessibilityRole="button"
                  accessibilityLabel={`Go to question ${index + 1}`}
                  className={`h-9 w-9 items-center justify-center rounded-lg ${
                    index === position
                      ? 'bg-primary'
                      : done
                        ? 'bg-primary-soft'
                        : 'bg-surface-muted'
                  }`}
                >
                  <AppText
                    className={`text-xs font-semibold ${
                      index === position
                        ? 'text-primary-foreground'
                        : done
                          ? 'text-primary'
                          : 'text-muted-foreground'
                    }`}
                  >
                    {index + 1}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
        </Card>

        <Pressable
          onPress={() => {
            abandonAttempt.mutate(attempt.id, { onSuccess: onExit });
          }}
          className="items-center py-2"
        >
          <AppText className="text-xs font-semibold text-destructive">Discard attempt</AppText>
        </Pressable>
      </ScrollView>

      <View className="absolute bottom-0 left-0 right-0 flex-row gap-2 border-t border-border bg-background/95 px-4 pb-6 pt-3">
        <Button
          label="Previous"
          variant="secondary"
          className="flex-1"
          disabled={position === 0}
          onPress={() => move(position - 1)}
        />
        <Button
          label={position + 1 >= questions.length ? 'Review' : 'Next'}
          className="flex-1"
          onPress={() => move(position + 1)}
        />
      </View>
    </Screen>
  );
}
