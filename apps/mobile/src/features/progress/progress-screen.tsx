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
import { useMyAttempts, useMyReport } from '@/hooks/use-student-attempts';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { useWorkspaceScope } from '@/hooks/use-workspace-scope';
import { formatDate, formatDuration, formatPercent } from '@/lib/format';

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-1 items-center">
      <AppText className="text-lg font-semibold" numberOfLines={1}>
        {value}
      </AppText>
      <AppText variant="caption" className="mt-0.5" numberOfLines={1}>
        {label}
      </AppText>
    </View>
  );
}

export function ProgressScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const {
    progress,
    loadingProgress,
    refetchProgress,
    isProgressRefetching,
    currentMidtermName,
    currentMidtermId,
  } = useWorkspaceScope();

  const report = useMyReport(currentMidtermId || undefined);
  const attempts = useMyAttempts(currentMidtermId || undefined);

  const loading = loadingProgress || report.isLoading;
  const totals = report.data?.totals;

  const refresh = () => {
    void refetchProgress();
    void report.refetch();
    void attempts.refetch();
  };

  const subjectRows = progress?.subjects ?? [];
  const weakest = report.data?.weakestConcepts ?? [];
  const history = attempts.data ?? report.data?.recentAttempts ?? [];

  return (
    <Screen>
      <ScreenHeader title="Progress" subtitle={currentMidtermName} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerClassName="gap-3 px-4 pb-28 pt-1"
        refreshControl={
          <RefreshControl
            refreshing={isProgressRefetching || report.isRefetching}
            onRefresh={refresh}
            tintColor={colors.primary}
          />
        }
      >
        {report.isError ? (
          <ErrorState
            description="We could not load your report."
            action={
              <AppText className="text-sm font-semibold text-primary" onPress={refresh}>
                Try again
              </AppText>
            }
          />
        ) : null}

        <Card className="p-4">
          <View className="flex-row items-center justify-between">
            <View>
              <AppText variant="label">Overall accuracy</AppText>
              <AppText className="mt-1 text-4xl font-semibold">
                {loading ? '—' : formatPercent(totals?.accuracy ?? 0)}
              </AppText>
            </View>
            <View className="h-14 w-14 items-center justify-center rounded-full bg-primary-soft">
              <Ionicons name="trending-up" size={24} color={colors.primary} />
            </View>
          </View>
          <View className="mt-3">
            <ProgressBar
              value={totals?.accuracy ?? 0}
              tone={toneForPercentage(totals?.accuracy ?? 0)}
            />
          </View>
          <View className="mt-4 flex-row">
            <Metric label="Attempts" value={loading ? '—' : String(totals?.attempts ?? 0)} />
            <Metric label="Questions" value={loading ? '—' : String(totals?.questions ?? 0)} />
            <Metric
              label="Avg score"
              value={loading ? '—' : formatPercent(totals?.averageScore ?? 0)}
            />
          </View>
        </Card>

        <Card className="p-4">
          <AppText variant="heading">By subject</AppText>
          {loading ? (
            <View className="mt-3">
              <SkeletonList rows={3} />
            </View>
          ) : subjectRows.length === 0 ? (
            <EmptyState
              icon={<Ionicons name="library-outline" size={22} color={colors.mutedForeground} />}
              title="No subject data yet"
              description="Complete a graded test to see accuracy per subject."
            />
          ) : (
            <View className="mt-3 gap-3.5">
              {subjectRows.map((row) => (
                <View key={row.subjectId}>
                  <View className="flex-row items-center justify-between gap-2">
                    <AppText className="flex-1 text-sm font-medium" numberOfLines={1}>
                      {row.subjectName}
                    </AppText>
                    <AppText className="text-xs font-semibold">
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
                </View>
              ))}
            </View>
          )}
        </Card>

        <Card className="p-4">
          <AppText variant="heading">Focus areas</AppText>
          {loading ? (
            <Skeleton className="mt-3 h-16" />
          ) : weakest.length === 0 ? (
            <EmptyState
              icon={<Ionicons name="locate-outline" size={22} color={colors.mutedForeground} />}
              title="Nothing weak yet"
              description="Your weakest concepts appear after a graded test."
            />
          ) : (
            <View className="mt-3 gap-3">
              {weakest.slice(0, 5).map((concept) => (
                <View key={concept.categoryId}>
                  <View className="flex-row items-center justify-between gap-2">
                    <AppText className="flex-1 text-sm" numberOfLines={1}>
                      {concept.concept}
                    </AppText>
                    <Badge label={concept.gapLevel} tone="warning" />
                  </View>
                  <View className="mt-1.5">
                    <ProgressBar
                      value={concept.percentage}
                      tone={toneForPercentage(concept.percentage)}
                    />
                  </View>
                </View>
              ))}
            </View>
          )}
        </Card>

        <Card className="p-4">
          <AppText variant="heading">Attempt history</AppText>
          {attempts.isLoading ? (
            <Skeleton className="mt-3 h-16" />
          ) : history.length === 0 ? (
            <EmptyState
              icon={<Ionicons name="time-outline" size={22} color={colors.mutedForeground} />}
              title="No attempts yet"
              description="Your graded tests will be listed here."
            />
          ) : (
            <View className="mt-2">
              {history.slice(0, 12).map((attempt) => (
                <Pressable
                  key={attempt.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${attempt.questionCount} questions, ${formatPercent(attempt.percentage)}`}
                  className="flex-row items-center justify-between gap-3 border-b border-border py-2.5 active:opacity-70 last:border-b-0"
                  onPress={() =>
                    attempt.subjectId
                      ? router.push(`/practice?subjectId=${encodeURIComponent(attempt.subjectId)}`)
                      : router.push('/practice')
                  }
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
                    tone={
                      attempt.voidedAt
                        ? 'neutral'
                        : attempt.percentage >= 50
                          ? 'success'
                          : 'destructive'
                    }
                  />
                </Pressable>
              ))}
            </View>
          )}
        </Card>
      </ScrollView>
    </Screen>
  );
}
