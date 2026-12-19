import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen, ScreenHeader } from '@/components/ui/screen';
import { SkeletonList } from '@/components/ui/skeleton';
import { AppText } from '@/components/ui/text';
import { useStudentAccess } from '@/hooks/use-student-access';
import { useStudentAssignments } from '@/hooks/use-student-attempts';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { useWorkspaceScope } from '@/hooks/use-workspace-scope';
import { assignmentUnlockOwner } from '@/lib/assignment-unlock';
import { FileAssignmentCard } from './file-assignment-card';
import { QuizAssignmentCard } from './quiz-assignment-card';

function isExpired(dueAt: string | null): boolean {
  return dueAt != null && new Date(dueAt).getTime() < Date.now();
}

export function AssignmentsScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const access = useStudentAccess();
  const { currentMidtermId, currentMidtermName } = useWorkspaceScope();
  const assignments = useStudentAssignments(currentMidtermId || undefined);

  const owner = assignmentUnlockOwner(access);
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
          <View className="gap-3">
            {quizzes.length > 0 ? (
              <AppText className="mt-1 text-sm font-semibold">Quizzes</AppText>
            ) : null}
            {quizzes.map((assignment) => (
              <QuizAssignmentCard
                key={assignment.id}
                assignment={assignment}
                owner={owner}
                signedIn={access.signedIn}
              />
            ))}

            {files.length > 0 ? (
              <AppText className="mt-2 text-sm font-semibold">File assignments</AppText>
            ) : null}
            {files.map((assignment) => (
              <FileAssignmentCard
                key={assignment.id}
                assignment={assignment}
                owner={owner}
                expired={false}
              />
            ))}

            {expiredFiles.length > 0 ? (
              <AppText className="mt-2 text-sm font-semibold">Expired file assignments</AppText>
            ) : null}
            {expiredFiles.map((assignment) => (
              <FileAssignmentCard
                key={assignment.id}
                assignment={assignment}
                owner={owner}
                expired
              />
            ))}
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}
