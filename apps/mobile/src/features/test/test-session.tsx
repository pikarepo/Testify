import { Ionicons } from '@expo/vector-icons';
import type {
  StartedAttempt,
  StartedQuestion,
  SubmittedAttempt,
  saveProgressType,
  submitAttemptType,
} from 'app-frontend';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ProgressBar } from '@/components/ui/progress';
import { Screen } from '@/components/ui/screen';
import { AppText } from '@/components/ui/text';
import { useAbandonAttempt, useSaveProgress, useSubmitAttempt } from '@/hooks/use-student-attempts';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { formatClock } from '@/lib/format';

type Answers = Record<string, number | null>;

function isWritten(question: StartedQuestion): boolean {
  return question.questionKind !== 'mcq';
}

/**
 * The clock pill owns its own 1s state so the tick re-renders only the pill,
 * not the whole session (options, palette, text input) every second.
 */
const ClockPill = memo(function ClockPill({
  expiresAt,
  onExpire,
}: {
  expiresAt: string;
  onExpire: () => void;
}) {
  const colors = useThemeColors();
  const [remaining, setRemaining] = useState(() =>
    Math.max(0, Math.round((new Date(expiresAt).getTime() - Date.now()) / 1000)),
  );
  const expiredRef = useRef(false);

  useEffect(() => {
    const target = new Date(expiresAt).getTime();
    if (Number.isNaN(target)) return;
    const tick = () => {
      const next = Math.max(0, Math.round((target - Date.now()) / 1000));
      setRemaining(next);
      if (next <= 0 && !expiredRef.current) {
        expiredRef.current = true;
        onExpire();
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [expiresAt, onExpire]);

  const lowTime = remaining < 300;
  return (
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
  );
});

/**
 * Question header. Memoized on primitives so typing an answer does not
 * re-render it on every keystroke.
 */
const QuestionCard = memo(function QuestionCard({
  prompt,
  position,
  total,
  difficulty,
  kind,
}: {
  prompt: string;
  position: number;
  total: number;
  difficulty: string;
  kind: 'mcq' | 'written';
}) {
  return (
    <Card className="p-4">
      <View className="flex-row flex-wrap items-center gap-2">
        <AppText variant="caption" className="flex-1">
          Question {position} of {total}
        </AppText>
        <Badge label={difficulty} tone="neutral" />
        <Badge label={kind === 'mcq' ? 'MCQ' : 'Written'} tone="primary" />
      </View>
      <AppText className="mt-3 text-base font-medium leading-6">{prompt}</AppText>
    </Card>
  );
});

/**
 * Question navigator. Takes an answered-flags string instead of the answer
 * maps so its props stay equal while the user types in one answer.
 */
const QuestionPalette = memo(function QuestionPalette({
  total,
  position,
  answeredKey,
  onSelect,
}: {
  total: number;
  position: number;
  answeredKey: string;
  onSelect: (index: number) => void;
}) {
  const indexes = Array.from({ length: total }, (_, index) => index);
  return (
    <Card className="p-3">
      <AppText variant="label">Questions</AppText>
      <View className="mt-2 flex-row flex-wrap gap-1.5">
        {indexes.map((index) => {
          const done = answeredKey[index] === '1';
          return (
            <Pressable
              key={index}
              onPress={() => onSelect(index)}
              accessibilityRole="button"
              accessibilityLabel={`Go to question ${index + 1}`}
              className={`h-9 w-9 items-center justify-center rounded-lg ${
                index === position ? 'bg-primary' : done ? 'bg-primary-soft' : 'bg-surface-muted'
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
  );
});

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

  // Resume where the student left off on another device, clamped to this
  // attempt's question list; older drafts without a position start at 0.
  const savedPosition = Math.max(0, Math.min(questions.length - 1, attempt.currentIndex ?? 0));
  const [position, setPosition] = useState(savedPosition);
  const [answers, setAnswersState] = useState<Answers>(() => {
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
  const [timeSpent, setTimeSpent] = useState<Record<string, number>>(() => {
    // Resume: seed from the draft so earlier time is never double-counted or lost.
    const initial: Record<string, number> = {};
    for (const draft of attempt.draftAnswers ?? []) {
      if (draft.timeSpentSeconds) initial[draft.questionId] = draft.timeSpentSeconds;
    }
    return initial;
  });
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');

  const saveProgress = useSaveProgress();
  const submitAttempt = useSubmitAttempt();
  const abandonAttempt = useAbandonAttempt();

  const questionStart = useRef(Date.now());
  const dirty = useRef(false);
  const submitted = useRef(false);
  const positionRef = useRef(savedPosition);
  const answersRef = useRef(answers);
  const textsRef = useRef(texts);
  const timeSpentRef = useRef(timeSpent);

  const current = questions[position];

  // One answered flag per question. The palette only needs this string, so it
  // is not re-rendered while text is being typed into an answer.
  const answeredKey = questions
    .map((question) =>
      isWritten(question)
        ? (texts[question.id] ?? '').trim()
          ? '1'
          : '0'
        : answers[question.id] != null
          ? '1'
          : '0',
    )
    .join('');
  const answeredCount = answeredKey.replaceAll('0', '').length;

  const answersPayload = useMemo<submitAttemptType['answers']>(
    () =>
      questions.map((question) => ({
        questionId: question.id,
        selectedOption: answers[question.id] ?? null,
        answerText: texts[question.id]?.trim() || null,
        timeSpentSeconds: timeSpent[question.id] ?? 0,
      })),
    [questions, answers, texts, timeSpent],
  );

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

  // Autosave a few seconds after the last change.
  const saveRef = useRef(saveProgress.mutate);
  useEffect(() => {
    saveRef.current = saveProgress.mutate;
  }, [saveProgress.mutate]);

  useEffect(() => {
    if (!dirty.current) return;
    const dto: saveProgressType = {
      answers: answersPayload,
      currentIndex: positionRef.current,
    };
    const id = setTimeout(() => {
      dirty.current = false;
      saveRef.current(
        { attemptId: attempt.id, dto },
        { onSuccess: (saved) => setSavedAt(saved.savedAt) },
      );
    }, 3500);
    return () => clearTimeout(id);
  }, [answersPayload, attempt.id]);

  const submitPayloadRef = useRef(answersPayload);
  submitPayloadRef.current = answersPayload;
  const submitMutateRef = useRef(submitAttempt.mutateAsync);
  submitMutateRef.current = submitAttempt.mutateAsync;

  const submit = useCallback(async () => {
    if (submitted.current) return;
    submitted.current = true;
    setError('');
    try {
      const grade = await submitMutateRef.current({
        attemptId: attempt.id,
        dto: { answers: submitPayloadRef.current },
      });
      onSubmitted(grade);
    } catch (cause) {
      submitted.current = false;
      setError(cause instanceof Error ? cause.message : 'Could not submit this attempt.');
    }
  }, [attempt.id, onSubmitted]);

  const handleExpire = useCallback(() => {
    void submit();
  }, [submit]);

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
    const clamped = Math.max(0, Math.min(questions.length - 1, next));
    const spent = Math.max(0, Math.round((Date.now() - questionStart.current) / 1000));
    const nextTimeSpent = {
      ...timeSpentRef.current,
      [current.id]: (timeSpentRef.current[current.id] ?? 0) + spent,
    };
    setTimeSpent(nextTimeSpent);
    questionStart.current = Date.now();
    positionRef.current = clamped;
    setPosition(clamped);
    dirty.current = true;
    // Sync right away on Next/Previous so the saved answers and the question
    // left on are already on the server if the student switches device.
    // A failed sync is shown but never blocks the navigation.
    saveRef.current(
      {
        attemptId: attempt.id,
        dto: {
          answers: questions.map((question) => ({
            questionId: question.id,
            selectedOption: answersRef.current[question.id] ?? null,
            answerText: textsRef.current[question.id]?.trim() || null,
            timeSpentSeconds: nextTimeSpent[question.id] ?? 0,
          })),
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
  };

  const written = isWritten(current);

  return (
    <Screen>
      <View className="flex-row items-center justify-between px-4 pb-2 pt-2">
        <View className="flex-row items-center gap-2">
          <ClockPill expiresAt={attempt.expiresAt} onExpire={handleExpire} />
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

        <QuestionCard
          prompt={current.prompt}
          position={position + 1}
          total={questions.length}
          difficulty={current.difficulty}
          kind={current.questionKind === 'mcq' ? 'mcq' : 'written'}
        />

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
                    setAnswersState((prev) => ({ ...prev, [current.id]: optionIndex }));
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

        <QuestionPalette
          total={questions.length}
          position={position}
          answeredKey={answeredKey}
          onSelect={move}
        />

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
          onPress={() => {
            if (position + 1 >= questions.length) {
              setConfirming(true);
            } else {
              move(position + 1);
            }
          }}
        />
      </View>
    </Screen>
  );
}
