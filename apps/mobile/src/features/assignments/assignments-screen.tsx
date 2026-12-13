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
import { useStudentAccess } from '@/hooks/use-student-access';
import { useStudentAssignments } from '@/hooks/use-student-attempts';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { useWorkspaceScope } from '@/hooks/use-workspace-scope';
import { formatDate } from '@/lib/format';

function isExpired(dueAt: string | null): boolean {
  return dueAt != null && new Date(dueAt).getTime() < Date.now();
}

export function AssignmentsScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const access = useStudentAccess();
  const { currentMidtermId, currentMidtermName } = useWorkspaceScope();
  const assignments = useStudentAssignments(currentMidtermId || undefined);

  const all = assignments.data ?? [];
  const quizzes = all.filter((item) => item.isActive && item.assignmentType !== 'file_assignment');
  const files = all.filter(
    (item) => item.assignmentType === 'file_assignment' && item.isActive && !isExpired(item.dueAt),
  );
  const expiredFiles = all.filter(
    (item) => item.assignmentType === 'file_assignment' && isExpired(item.dueAt),
  );
  const items = [...quizzes, ...files];

  return (
    <Screen>
      <ScreenHeader
        title="Assignments & quizzes"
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
        ) : items.length === 0 && expiredFiles.length === 0 ? (
          <EmptyState
            icon={<Ionicons name="calendar-outline" size={24} color={colors.mutedForeground} />}
            title="Nothing assigned"
            description="Quizzes and file assignments from your instructor appear here when they are published."
          />
        ) : (
          <>
            {quizzes.length > 0 ? (
              <AppText className="mt-1 text-sm font-semibold">Quizzes</AppText>
            ) : null}
            {quizzes.map((assignment) => (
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
                  {assignment.maxAttempts != null ? (
                    <Badge label={`${assignment.maxAttempts} attempts`} tone="neutral" />
                  ) : null}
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
                        `/test?quizId=${encodeURIComponent(assignment.id)}&assignmentId=${encodeURIComponent(assignment.id)}&count=${assignment.questionCount}`,
                      )
                    }
                    icon={<Ionicons name="play" size={14} color={colors.primaryForeground} />}
                  />
                </View>
              </Card>
            ))}

            {files.length > 0 ? (
              <AppText className="mt-2 text-sm font-semibold">File assignments</AppText>
            ) : null}
            {files.map((assignment) => (
              <Card key={assignment.id} className="p-4">
                <View className="flex-row items-start justify-between gap-3">
                  <AppText className="flex-1 text-base font-semibold" numberOfLines={2}>
                    {assignment.title}
                  </AppText>
                  <Badge
                    label={assignment.dueAt ? `Due ${formatDate(assignment.dueAt)}` : 'Open'}
                    tone="warning"
                  />
                </View>

                {assignment.description ? (
                  <AppText variant="caption" className="mt-1" numberOfLines={2}>
                    {assignment.description}
                  </AppText>
                ) : null}

                <View className="mt-2 flex-row flex-wrap items-center gap-2">
                  <Badge label="Safe file" tone="neutral" />
                  {assignment.subjectName ? (
                    <Badge label={assignment.subjectName} tone="primary" />
                  ) : null}
                </View>

                <AppText variant="caption" className="mt-3">
                  Open this assignment on the web to download the teacher file and submit your safe
                  file before the due time.
                </AppText>
              </Card>
            ))}

            {expiredFiles.length > 0 ? (
              <AppText className="mt-2 text-sm font-semibold">Expired file assignments</AppText>
            ) : null}
            {expiredFiles.map((assignment) => (
              <Card key={assignment.id} className="p-4">
                <View className="flex-row items-start justify-between gap-3">
                  <AppText className="flex-1 text-base font-semibold" numberOfLines={2}>
                    {assignment.title}
                  </AppText>
                  <Badge label="Expired" tone="neutral" />
                </View>
                {assignment.dueAt ? (
                  <AppText variant="caption" className="mt-1">
                    Due {formatDate(assignment.dueAt)}
                  </AppText>
                ) : null}
              </Card>
            ))}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}
