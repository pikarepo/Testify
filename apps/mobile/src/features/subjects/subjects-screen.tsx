import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ProgressBar, toneForPercentage } from '@/components/ui/progress';
import { Screen, ScreenHeader } from '@/components/ui/screen';
import { SkeletonList } from '@/components/ui/skeleton';
import { AppText } from '@/components/ui/text';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { useWorkspaceScope } from '@/hooks/use-workspace-scope';
import { formatPercent } from '@/lib/format';

export function SubjectsScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const {
    subjects,
    loadingSubjects,
    progress,
    loadingProgress,
    refetchProgress,
    isProgressRefetching,
    currentMidtermName,
    currentMidtermId,
  } = useWorkspaceScope();

  const loading = loadingSubjects || loadingProgress;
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

  return (
    <Screen>
      <ScreenHeader
        title="Subjects"
        subtitle={currentMidtermName}
        onBack={() => router.back()}
        actions={<Badge label={String(subjectRows.length)} tone="neutral" />}
      />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerClassName="gap-3 px-4 pb-16 pt-1"
        refreshControl={
          <RefreshControl
            refreshing={isProgressRefetching}
            onRefresh={() => void refetchProgress()}
            tintColor={colors.primary}
          />
        }
      >
        {loading ? (
          <SkeletonList rows={5} />
        ) : subjectRows.length === 0 ? (
          <EmptyState
            icon={<Ionicons name="library-outline" size={24} color={colors.mutedForeground} />}
            title="No subjects yet"
            description="Your administrator adds subjects once they are published."
          />
        ) : (
          subjectRows.map((row) => (
            <Pressable
              key={row.subjectId}
              accessibilityRole="button"
              onPress={() =>
                router.push(`/practice?subjectId=${encodeURIComponent(row.subjectId)}`)
              }
              className="active:opacity-80"
            >
              <Card className="p-4">
                <View className="flex-row items-center justify-between gap-3">
                  <AppText className="flex-1 text-base font-semibold" numberOfLines={1}>
                    {row.subjectName}
                  </AppText>
                  <AppText
                    className="text-sm font-semibold"
                    style={{ fontVariant: ['tabular-nums'] }}
                  >
                    {formatPercent(row.accuracy)}
                  </AppText>
                </View>
                <View className="mt-2">
                  <ProgressBar value={row.accuracy} tone={toneForPercentage(row.accuracy)} />
                </View>
                <AppText variant="caption" className="mt-2" numberOfLines={1}>
                  {row.attempts} attempt{row.attempts === 1 ? '' : 's'}
                  {row.weakestConcept ? ` · weakest: ${row.weakestConcept}` : ' · no attempts yet'}
                </AppText>
              </Card>
            </Pressable>
          ))
        )}
      </ScrollView>
    </Screen>
  );
}
