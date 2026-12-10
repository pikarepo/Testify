import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen, ScreenHeader } from '@/components/ui/screen';
import { SkeletonList } from '@/components/ui/skeleton';
import { AppText } from '@/components/ui/text';
import { useStudentAssignments } from '@/hooks/use-student-attempts';
import { useStudentAccess } from '@/hooks/use-student-access';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { useWorkspaceScope } from '@/hooks/use-workspace-scope';
import { formatDate } from '@/lib/format';

export function AssignmentsScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const access = useStudentAccess();
  const { currentMidtermId, currentMidtermName } = useWorkspaceScope();
  const assignments = useStudentAssignments(currentMidtermId || undefined);

  const items = (assignments.data ?? []).filter((item) => item.isActive);

  return (
    <Screen>
      <ScreenHeader
        title="Assignments"
        subtitle={currentMidtermName}
        onBack={() => router.back()}
        actions={<Badge label={String(items.length)} tone="warning" />}
      />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerClassName="gap-3 px-4 pb-16 pt-1"
        refreshControl={
          <RefreshControl
            refreshing={assignments.isRefetching}
            onRefresh={() => void assignments.refetch()}
            tintColor={colors.primary}
          />
        }
      >
        {!access.signedIn ? (
          <AppText className="rounded-xl bg-warning-soft px-3 py-2.5 text-xs text-warning">
            Assignments are recorded against a student account. You can still browse your class
            subjects and practise as a guest.
          </AppText>
        ) : null}

        {assignments.isLoading ? (
          <SkeletonList rows={3} />
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Ionicons name="calendar-outline" size={24} color={colors.mutedForeground} />}
            title="Nothing assigned"
            description="Quizzes from your instructor appear here when they are published."
          />
        ) : (
          items.map((assignment) => (
            <Card key={assignment.id} className="p-4">
              <View className="flex-row items-start justify-between gap-3">
                <AppText className="flex-1 text-base font-semibold" numberOfLines={2}>
                  {assignment.title}
                </AppText>
                {assignment.dueAt ? (
                  <Badge label={`Due ${formatDate(assignment.dueAt)}`} tone="warning" />
                ) : (
                  <Badge label="Open" tone="success" />
                )}
              </View>

              {assignment.description ? (
                <AppText variant="caption" className="mt-1" numberOfLines={2}>
                  {assignment.description}
                </AppText>
              ) : null}

              <View className="mt-2 flex-row flex-wrap items-center gap-2">
                <Badge label={`${assignment.questionCount} questions`} tone="neutral" />
                {assignment.subjectName ? (
                  <Badge label={assignment.subjectName} tone="primary" />
                ) : null}
              </View>

              <View className="mt-3">
                <Button
                  label="Start test"
                  fullWidth
                  disabled={!access.signedIn}
                  onPress={() =>
                    router.push(
                      `/test?assignmentId=${encodeURIComponent(assignment.id)}&count=${assignment.questionCount}`,
                    )
                  }
                  icon={<Ionicons name="play" size={14} color={colors.primaryForeground} />}
                />
              </View>
            </Card>
          ))
        )}
      </ScrollView>
    </Screen>
  );
}
