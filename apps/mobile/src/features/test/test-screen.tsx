import { Ionicons } from '@expo/vector-icons';
import type {
  DifficultyModeValue,
  QuestionKindValue,
  StartedAttempt,
  SubmittedAttempt,
} from 'app-frontend';
import {
  useAbandonAttempt,
  useActiveAttempt,
  useQuizBlueprint,
  useStartAttempt,
} from 'app-frontend';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { EmptyState, ErrorState } from '@/components/ui/empty-state';
import { Screen, ScreenHeader } from '@/components/ui/screen';
import { Skeleton } from '@/components/ui/skeleton';
import { AppText } from '@/components/ui/text';
import { useStudentAccess } from '@/hooks/use-student-access';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { useWorkspaceScope } from '@/hooks/use-workspace-scope';
import { formatDateTime } from '@/lib/format';
import { TestResult } from './test-result';
import { TestSession } from './test-session';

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

type Step = 'setup' | 'session' | 'result';

function Setup({
  onStarted,
  onResume,
  assignmentId,
  initialCount,
}: {
  onStarted: (attempt: StartedAttempt) => void;
  onResume: (attempt: StartedAttempt) => void;
  assignmentId?: string;
  initialCount?: number;
}) {
  const colors = useThemeColors();
  const access = useStudentAccess();
  const { currentMidtermId, currentMidtermName } = useWorkspaceScope();

  const [subjectId, setSubjectId] = useState('');
  const [chapterId, setChapterId] = useState('');
  const [count, setCount] = useState(initialCount ?? 10);
  const [kinds, setKinds] = useState<QuestionKindValue[]>([]);
  const [difficulty, setDifficulty] = useState<DifficultyModeValue>('mixed');

  const activeAttempt = useActiveAttempt();
  const start = useStartAttempt();
  const abandon = useAbandonAttempt();

  const blueprint = useQuizBlueprint({
    subjectId: subjectId || undefined,
    chapterId: chapterId || undefined,
    midtermId: currentMidtermId || undefined,
    difficultyMode: difficulty,
  });

  const router = useRouter();
  if (!access.signedIn) {
    return (
      <Screen>
        <ScreenHeader title="Graded test" subtitle={currentMidtermName} />
        <EmptyState
          icon={<Ionicons name="shield-outline" size={24} color={colors.mutedForeground} />}
          title="A student account is required"
          description="Graded tests are timed and recorded against your account. Practice is open to guests — open the Practice tab to study without signing in."
          action={<Button label="Sign in with Google" onPress={() => router.push('/sign-in')} />}
        />
      </Screen>
    );
  }

  const subjects = blueprint.data?.subjects ?? [];
  const chapters = blueprint.data?.chapters ?? [];
  const active = activeAttempt.data;
  const locked = Boolean(assignmentId);
  const canStart = (locked || Boolean(subjectId)) && count > 0 && !start.isPending;
  const error = start.error instanceof Error ? start.error.message : '';

  const begin = () => {
    start.mutate(
      {
        questionCount: count,
        subjectId: locked ? undefined : subjectId || undefined,
        chapterId: locked ? undefined : chapterId || undefined,
        assignmentId: assignmentId || undefined,
        midtermId: currentMidtermId || undefined,
        questionKinds: locked || !kinds.length ? undefined : kinds,
        difficultyMode: difficulty,
      },
      { onSuccess: onStarted },
    );
  };

  if (locked) {
    return (
      <Screen>
        <ScreenHeader title="Assignment" subtitle={currentMidtermName} />
        <ScrollView contentContainerClassName="gap-3 px-4 pb-16 pt-1">
          <Card className="p-4">
            <AppText variant="heading">Starting from an assignment</AppText>
            <AppText variant="caption" className="mt-1 leading-5">
              Length, subjects and question mix are set by your instructor. The timer starts as soon
              as you begin.
            </AppText>
            <View className="mt-3 flex-row gap-2">
              <Badge label={`${count} questions`} tone="neutral" />
            </View>
            {error ? (
              <AppText className="mt-3 rounded-xl bg-destructive-soft px-3 py-2 text-xs text-destructive">
                {error}
              </AppText>
            ) : null}
            <Button
              label={start.isPending ? 'Starting…' : 'Start assignment test'}
              size="lg"
              fullWidth
              className="mt-4"
              loading={start.isPending}
              disabled={start.isPending}
              onPress={begin}
            />
          </Card>
        </ScrollView>
      </Screen>
    );
  }

  return (
    <Screen>
      <ScreenHeader title="Graded test" subtitle={`Timed · autosaved · ${currentMidtermName}`} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerClassName="gap-3 px-4 pb-36 pt-1"
        keyboardShouldPersistTaps="handled"
      >
        {active ? (
          <Card className="border-warning/40 bg-warning-soft p-4">
            <View className="flex-row items-center justify-between">
              <AppText variant="heading">Resume attempt</AppText>
              <Badge label="In progress" tone="warning" />
            </View>
            <AppText variant="caption" className="mt-1">
              {active.questionCount} questions · expires {formatDateTime(active.expiresAt)}
            </AppText>
            <View className="mt-3 flex-row gap-2">
              <Button label="Resume" onPress={() => onResume(active)} />
              <Button
                label="Discard"
                variant="secondary"
                loading={abandon.isPending}
                onPress={() => abandon.mutate(active.id)}
              />
            </View>
          </Card>
        ) : null}

        <Card className="p-4">
          <AppText variant="label">Subject</AppText>
          {blueprint.isLoading ? (
            <Skeleton className="mt-2 h-11" />
          ) : blueprint.isError ? (
            <ErrorState
              title="Could not load the question bank"
              description="Check your connection and pull to refresh."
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
                  onPress={() => setChapterId(chapter.id === chapterId ? '' : chapter.id)}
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
                onPress={() =>
                  setKinds((current) =>
                    current.includes(kind.value)
                      ? current.filter((item) => item !== kind.value)
                      : [...current, kind.value],
                  )
                }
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

        <Card className="p-4">
          <View className="flex-row items-center justify-between">
            <AppText variant="label">Available</AppText>
            <AppText className="text-sm font-semibold">
              {blueprint.data?.totalQuestions ?? 0} questions
            </AppText>
          </View>
          <AppText variant="caption" className="mt-1">
            {blueprint.data?.chapters.length ?? 0} chapters in this scope.
          </AppText>
        </Card>

        {error ? (
          <AppText className="rounded-xl bg-destructive-soft px-3 py-2 text-xs text-destructive">
            {error}
          </AppText>
        ) : null}
      </ScrollView>

      <View className="absolute bottom-0 left-0 right-0 border-t border-border bg-background/95 px-4 pb-6 pt-3">
        <Button
          label={start.isPending ? 'Starting…' : 'Start graded test'}
          size="lg"
          fullWidth
          loading={start.isPending}
          disabled={!canStart || Boolean(activeAttempt.data)}
          onPress={begin}
          icon={<Ionicons name="shield-checkmark" size={16} color={colors.primaryForeground} />}
        />
        <AppText variant="caption" className="mt-2 text-center">
          {activeAttempt.data
            ? 'Finish or discard the attempt in progress first.'
            : 'The timer starts as soon as you begin.'}
        </AppText>
      </View>
    </Screen>
  );
}

export function TestScreen({
  initialAssignmentId,
  initialCount,
}: {
  initialAssignmentId?: string;
  initialCount?: number;
}) {
  const [step, setStep] = useState<Step>('setup');
  const [attempt, setAttempt] = useState<StartedAttempt | null>(null);
  const [grade, setGrade] = useState<SubmittedAttempt | null>(null);

  const reset = () => {
    setAttempt(null);
    setGrade(null);
    setStep('setup');
  };

  if (step === 'session' && attempt) {
    return (
      <TestSession
        attempt={attempt}
        onExit={reset}
        onSubmitted={(result) => {
          setGrade(result);
          setAttempt(null);
          setStep('result');
        }}
      />
    );
  }

  if (step === 'result' && grade) {
    return <TestResult grade={grade} onReset={reset} />;
  }

  return (
    <Setup
      assignmentId={initialAssignmentId}
      initialCount={initialCount}
      onStarted={(started) => {
        setAttempt(started);
        setStep('session');
      }}
      onResume={(started) => {
        setAttempt(started);
        setStep('session');
      }}
    />
  );
}
