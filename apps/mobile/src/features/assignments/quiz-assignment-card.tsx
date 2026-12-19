import { Ionicons } from '@expo/vector-icons';
import type { QuizAssignment } from 'app-shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/input';
import { AppText } from '@/components/ui/text';
import { useAssignmentPassword } from '@/hooks/use-assignment-password';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { formatDate } from '@/lib/format';
import { QuizPaperUpload } from './quiz-paper-upload';

/**
 * Quiz assignment card: password gate before opening the test, plus the
 * written-paper panel when the instructor enabled paper uploads. Mirrors the
 * web quizzes page behaviour.
 */
export function QuizAssignmentCard({
  assignment,
  owner,
  signedIn,
}: {
  assignment: QuizAssignment;
  owner: string;
  signedIn: boolean;
}) {
  const router = useRouter();
  const colors = useThemeColors();
  const [showPaper, setShowPaper] = useState(false);
  const password = useAssignmentPassword(assignment.id, assignment.requiresPassword, owner);
  const locked = password.needsPassword && !password.isUnlocked;

  function openTest() {
    if (locked) return;
    router.push(
      `/test?quizId=${encodeURIComponent(assignment.id)}&assignmentId=${encodeURIComponent(assignment.id)}&count=${assignment.questionCount}`,
    );
  }

  return (
    <>
      <Card className="p-4">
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
          {assignment.subjectName ? <Badge label={assignment.subjectName} tone="primary" /> : null}
          {assignment.requiresPassword ? <Badge label="Password" tone="warning" /> : null}
          {assignment.paperUploadEnabled ? <Badge label="Paper upload" tone="neutral" /> : null}
        </View>

        {locked ? (
          <View className="mt-3 gap-2">
            <Field
              label="Quiz password"
              value={password.input}
              onChangeText={password.setInput}
              placeholder="Ask your instructor"
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              editable={!password.busy}
              error={password.error || undefined}
            />
            <Button
              label={password.busy ? 'Unlocking…' : 'Unlock quiz'}
              fullWidth
              loading={password.busy}
              onPress={() => void password.unlock()}
              icon={<Ionicons name="lock-open" size={15} color={colors.primaryForeground} />}
            />
          </View>
        ) : null}

        {password.needsPassword && password.isUnlocked ? (
          <View className="mt-3 flex-row items-center justify-between gap-2">
            <AppText className="text-xs font-semibold text-success">Unlocked</AppText>
            <Button label="Lock" variant="ghost" size="sm" onPress={password.lock} />
          </View>
        ) : null}

        <View className="mt-3 flex-row gap-2">
          <Button
            label="Start test"
            className="flex-1"
            disabled={!signedIn || locked}
            onPress={openTest}
            icon={<Ionicons name="play" size={14} color={colors.primaryForeground} />}
          />
          {assignment.paperUploadEnabled ? (
            <Button
              label={showPaper ? 'Hide paper' : 'Paper'}
              variant="secondary"
              onPress={() => setShowPaper((current) => !current)}
              icon={<Ionicons name="document-attach-outline" size={15} color={colors.foreground} />}
            />
          ) : null}
        </View>
      </Card>

      {showPaper && assignment.paperUploadEnabled ? (
        <QuizPaperUpload assignment={assignment} owner={owner} />
      ) : null}
    </>
  );
}
