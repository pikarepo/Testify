import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { EmptyState, ErrorState } from '@/components/ui/empty-state';
import { ProgressBar, toneForPercentage } from '@/components/ui/progress';
import { Screen, ScreenHeader } from '@/components/ui/screen';
import { Skeleton, SkeletonList } from '@/components/ui/skeleton';
import { AppText } from '@/components/ui/text';
import { useMyAttempts, useMyReport, useStudentAssignments } from '@/hooks/use-student-attempts';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { useWorkspaceScope } from '@/hooks/use-workspace-scope';
import { firstNameOf, formatDate, formatDuration, formatPercent } from '@/lib/format';

function StatTile({
  label,
  value,
  icon,
  tone = 'neutral',
}: {
  label: string;
  value: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  tone?: 'neutral' | 'primary' | 'success' | 'warning';
}) {
  const colors = useThemeColors();
  const iconColor =
    tone === 'success'
      ? colors.success
      : tone === 'warning'
        ? colors.warning
        : tone === 'primary'
          ? colors.primary
          : colors.mutedForeground;

  return (
    <Card className="flex-1 p-3.5">
      <View className="flex-row items-center justify-between">
        <AppText variant="label" numberOfLines={1} className="flex-1">
          {label}
        </AppText>
        <Ionicons name={icon} size={15} color={iconColor} />
      </View>
      <AppText className="mt-2 text-2xl font-semibold text-foreground" numberOfLines={1}>
        {value}
      </AppText>
    </Card>
  );
}

export function DashboardScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const {
    access,
    subjects,
    loadingSubjects,
    progress,
    loadingProgress,
    refetchProgress,
    isProgressRefetching,
    currentMidtermId,
    currentMidtermName,
  } = useWorkspaceScope();

  const report = useMyReport(currentMidtermId || undefined);
  const attempts = useMyAttempts(currentMidtermId || undefined);
  const assignments = useStudentAssignments(currentMidtermId || undefined);

  const loading = loadingProgress || loadingSubjects || report.isLoading;
  const failed = report.isError || attempts.isError;
  const totals = report.data?.totals;

  const midterm = progress?.midterms.find((entry) => entry.midtermId === currentMidtermId);
  const rows = midterm?.subjects ?? progress?.subjects ?? [];
  const known = new Set(rows.map((row) => row.subjectId));
  const subjectRows = [
    ...rows,
    ...subjects
      .filter((subject) => !known.has(subject.id))
      .map((subject) => ({
        subjectId: subject.id,
        subjectName: subject.name,
        attempts: 0,
        questions: 0,
        correct: 0,
        accuracy: 0,
        lastAttemptAt: null,
        weakestConcept: null,
      })),
  ];

  const activeAssignments = (assignments.data ?? []).filter((item) => item.isActive);
  const weakest = report.data?.weakestConcepts?.[0];
  const recentAttempts = (report.data?.recentAttempts ?? attempts.data ?? []).slice(0, 4);
  const topicStats = (report.data?.byCategory ?? []).slice(0, 4);

  const refreshing =
    report.isRefetching ||
    attempts.isRefetching ||
    assignments.isRefetching ||
    isProgressRefetching;

  const refresh = () => {
    void report.refetch();
    void attempts.refetch();
    void assignments.refetch();
    void refetchProgress();
  };

  return (
    <Screen>
      <ScreenHeader
        title={access.signedIn ? `Hi, ${firstNameOf(access.profile?.fullName)}` : 'Hello'}
        subtitle={`${currentMidtermName}${access.className ? ` · ${access.className}` : ''}`}
        actions={
          <View className="h-10 w-10 items-center justify-center rounded-full bg-primary-soft">
            <Ionicons name="person" size={18} color={colors.primary} />
          </View>
        }
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerClassName="gap-3 px-4 pb-28 pt-1"
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />
        }
      >
        {failed ? (
          <ErrorState
            description="We could not load your dashboard. Check your connection and try again."
            action={
              <AppText
                className="text-sm font-semibold text-primary"
                onPress={refresh}
                suppressHighlighting
              >
                Try again
              </AppText>
            }
          />
        ) : null}

        <View className="flex-row gap-2.5">
          <StatTile
            label="Subjects"
            value={loading ? '—' : String(subjects.length)}
            icon="library-outline"
            tone="primary"
          />
          <StatTile
            label="Assignments"
            value={loading ? '—' : String(activeAssignments.length)}
            icon="calendar-outline"
            tone="warning"
          />
        </View>
        <View className="flex-row gap-2.5">
          <StatTile
            label="Average"
            value={loading ? '—' : formatPercent(totals?.averageScore ?? 0)}
            icon="trophy-outline"
            tone="success"
          />
          <StatTile
            label="Attempts"
            value={loading ? '—' : String(totals?.attempts ?? 0)}
            icon="time-outline"
          />
        </View>

        <Card className="bg-primary-soft p-4">
          <View className="flex-row items-center gap-2">
            <Ionicons name="sparkles" size={16} color={colors.primary} />
            <AppText className="text-xs font-semibold uppercase tracking-widest text-primary">
              Focus next
            </AppText>
          </View>
          <AppText className="mt-2 text-lg font-semibold text-foreground">
            {weakest?.concept ?? 'Start your first practice set'}
          </AppText>
          <AppText variant="caption" className="mt-1">
            {weakest
              ? `${weakest.categoryName} · ${formatPercent(weakest.percentage)} accuracy`
              : 'Pick a subject and the app adapts as you learn.'}
          </AppText>
          <View className="mt-3 flex-row gap-2">
            <AppText
              className="overflow-hidden rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground"
              onPress={() => router.push('/practice')}
              suppressHighlighting
            >
              Practice now
            </AppText>
            <AppText
              className="overflow-hidden rounded-xl bg-surface px-4 py-2.5 text-sm font-semibold text-foreground"
              onPress={() => router.push('/test')}
              suppressHighlighting
            >
              Local Test
            </AppText>
          </View>
        </Card>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Study content"
          onPress={() => router.push('/content')}
          className="active:opacity-80"
        >
          <Card className="flex-row items-center gap-3 p-4">
            <View className="h-10 w-10 items-center justify-center rounded-xl bg-primary-soft">
              <Ionicons name="folder-open" size={18} color={colors.primary} />
            </View>
            <View className="flex-1">
              <AppText className="text-sm font-semibold text-foreground">Study content</AppText>
              <AppText variant="caption" numberOfLines={1}>
                Notes, slides and links for each chapter
              </AppText>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.mutedForeground} />
          </Card>
        </Pressable>

        <Card>
          <View className="flex-row items-center justify-between px-4 pt-4">
            <AppText variant="heading">Subjects</AppText>
            <AppText
              className="text-xs font-semibold text-primary"
              onPress={() => router.push('/subjects')}
              suppressHighlighting
            >
              See all
            </AppText>
          </View>

          {loading ? (
            <View className="p-4">
              <SkeletonList rows={3} />
            </View>
          ) : subjectRows.length === 0 ? (
            <EmptyState
              icon={<Ionicons name="book-outline" size={22} color={colors.mutedForeground} />}
              title="No subjects yet"
              description="Your administrator adds subjects once they are published."
            />
          ) : (
            <View className="p-2">
              {subjectRows.slice(0, 5).map((row) => (
                <Pressable
                  key={row.subjectId}
                  className="rounded-xl p-2 active:opacity-70"
                  onPress={() =>
                    router.push(`/practice?subjectId=${encodeURIComponent(row.subjectId)}`)
                  }
                >
                  <View className="flex-row items-center justify-between gap-2">
                    <AppText className="flex-1 text-sm font-medium" numberOfLines={1}>
                      {row.subjectName}
                    </AppText>
                    <AppText
                      className="text-xs font-semibold"
                      style={{ color: colors.mutedForeground, fontVariant: ['tabular-nums'] }}
                    >
                      {formatPercent(row.accuracy)}
                    </AppText>
                  </View>
                  <View className="mt-1.5">
                    <ProgressBar value={row.accuracy} tone={toneForPercentage(row.accuracy)} />
                  </View>
                  <AppText variant="caption" className="mt-1" numberOfLines={1}>
                    {row.attempts} attempt{row.attempts === 1 ? '' : 's'}
                    {row.weakestConcept ? ` · weakest: ${row.weakestConcept}` : ''}
                  </AppText>
                </Pressable>
              ))}
            </View>
          )}
        </Card>

        <Card>
          <View className="flex-row items-center justify-between px-4 pt-4">
            <AppText variant="heading">Recent attempts</AppText>
            <AppText
              className="text-xs font-semibold text-primary"
              onPress={() => router.push('/progress')}
              suppressHighlighting
            >
              See all
            </AppText>
          </View>

          {loading ? (
            <View className="p-4">
              <Skeleton className="h-12" />
            </View>
          ) : recentAttempts.length === 0 ? (
            <EmptyState
              icon={
                <Ionicons name="stats-chart-outline" size={22} color={colors.mutedForeground} />
              }
              title="No attempts yet"
              description="Take a local test to see scores and study time here."
            />
          ) : (
            <View className="p-2">
              {recentAttempts.map((attempt) => {
                const tone = attempt.voidedAt
                  ? 'neutral'
                  : attempt.percentage >= 50
                    ? 'success'
                    : 'destructive';
                return (
                  <View
                    key={attempt.id}
                    className="flex-row items-center justify-between gap-3 rounded-xl px-2 py-2.5"
                  >
                    <View className="flex-1">
                      <AppText className="text-sm font-medium" numberOfLines={1}>
                        {attempt.questionCount} questions
                      </AppText>
                      <AppText variant="caption" numberOfLines={1}>
                        {formatDate(attempt.submittedAt ?? attempt.startedAt)} ·{' '}
                        {formatDuration(attempt.durationSeconds)}
                      </AppText>
                    </View>
                    <Badge
                      label={attempt.voidedAt ? 'Voided' : formatPercent(attempt.percentage)}
                      tone={tone}
                    />
                  </View>
                );
              })}
            </View>
          )}
        </Card>

        <Card>
          <View className="flex-row items-center justify-between px-4 pt-4">
            <AppText variant="heading">Assignments</AppText>
            <AppText
              className="text-xs font-semibold text-primary"
              onPress={() => router.push('/assignments')}
              suppressHighlighting
            >
              See all
            </AppText>
          </View>

          {assignments.isLoading ? (
            <View className="p-4">
              <Skeleton className="h-12" />
            </View>
          ) : activeAssignments.length === 0 ? (
            <EmptyState
              icon={<Ionicons name="calendar-outline" size={22} color={colors.mutedForeground} />}
              title="Nothing assigned"
              description="Quizzes from your instructor appear here."
            />
          ) : (
            <View className="p-2">
              {activeAssignments.slice(0, 4).map((assignment) => (
                <Pressable
                  key={assignment.id}
                  accessibilityRole="button"
                  accessibilityLabel={
                    assignment.assignmentType === 'file_assignment'
                      ? `${assignment.title}, file assignment`
                      : `${assignment.title}, ${assignment.questionCount} questions`
                  }
                  className="rounded-xl px-2 py-2.5 active:opacity-70"
                  onPress={() => router.push('/assignments')}
                >
                  <AppText className="text-sm font-medium" numberOfLines={1}>
                    {assignment.title}
                  </AppText>
                  <AppText variant="caption" numberOfLines={1}>
                    {assignment.assignmentType === 'file_assignment'
                      ? 'File assignment'
                      : `${assignment.questionCount} questions`}
                    {assignment.dueAt ? ` · due ${formatDate(assignment.dueAt)}` : ''}
                  </AppText>
                </Pressable>
              ))}
            </View>
          )}
        </Card>

        {topicStats.length > 0 ? (
          <Card>
            <View className="px-4 pt-4">
              <AppText variant="heading">Topic performance</AppText>
            </View>
            <View className="gap-3 p-4">
              {topicStats.map((stat) => (
                <View key={stat.key}>
                  <View className="flex-row items-center justify-between gap-3">
                    <AppText className="flex-1 text-xs" numberOfLines={1}>
                      {stat.label}
                    </AppText>
                    <AppText
                      className="text-xs font-semibold"
                      style={{ fontVariant: ['tabular-nums'] }}
                    >
                      {formatPercent(stat.percentage)}
                    </AppText>
                  </View>
                  <View className="mt-1.5">
                    <ProgressBar
                      value={stat.percentage}
                      tone={toneForPercentage(stat.percentage)}
                    />
                  </View>
                </View>
              ))}
            </View>
          </Card>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
