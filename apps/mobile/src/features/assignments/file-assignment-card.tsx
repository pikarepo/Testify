import { Ionicons } from '@expo/vector-icons';
import {
  useDeleteAssignmentFile,
  useMyPaperSubmission,
  useSubmitFileAssignment,
  useUploadAssignmentFile,
} from 'app-frontend';
import type { QuizAssignment } from 'app-shared';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/input';
import { AppText } from '@/components/ui/text';
import { useAssignmentPassword } from '@/hooks/use-assignment-password';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { formatDate } from '@/lib/format';
import { pickAssignmentFile } from '@/lib/mobile-file-picker';

function formatFileSize(size: number | null | undefined): string {
  if (size == null) return '';
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function submissionBadgeLabel(
  submitted: boolean,
  expired: boolean,
  hasFile: boolean,
): 'Submitted' | 'Expired' | 'Draft' | 'Not submitted' {
  if (submitted) return 'Submitted';
  if (expired) return 'Expired';
  if (hasFile) return 'Draft';
  return 'Not submitted';
}

/**
 * One open or expired file assignment with the full submission flow the web
 * build offers: teacher file, password unlock, safe-file upload, replace,
 * remove and submit.
 */
export function FileAssignmentCard({
  assignment,
  owner,
  expired,
}: {
  assignment: QuizAssignment;
  owner: string;
  expired: boolean;
}) {
  const colors = useThemeColors();
  const query = useMyPaperSubmission(assignment.id);
  const upload = useUploadAssignmentFile();
  const remove = useDeleteAssignmentFile();
  const submit = useSubmitFileAssignment();
  const password = useAssignmentPassword(assignment.id, assignment.requiresPassword, owner);

  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');

  const submission = query.data ?? null;
  const submitted = submission?.status === 'submitted';
  const locked = submitted || expired;
  const hasFile = Boolean(submission?.fileName);
  const badgeLabel = submissionBadgeLabel(submitted, expired, hasFile);
  const badgeTone = submitted ? 'success' : expired ? 'destructive' : 'neutral';
  const needsPassword = password.needsPassword;
  const isUnlocked = password.isUnlocked;
  const unlockRequired = needsPassword && !locked && !isUnlocked;

  async function onPickFile() {
    if (needsPassword && !password.activePassword) {
      setActionError('Unlock the assignment with its password before uploading.');
      return;
    }
    const picked = await pickAssignmentFile();
    if (!picked) return;
    setActionError('');
    password.clearError();
    setBusy(true);
    try {
      await upload.mutateAsync({
        assignmentId: assignment.id,
        file: picked.file,
        password: password.activePassword,
      });
    } catch (cause) {
      password.handlePasswordError(cause, 'Could not upload the file.');
    } finally {
      setBusy(false);
    }
  }

  function confirmRemove() {
    Alert.alert('Remove this file?', 'You can upload a replacement before the due time.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          setActionError('');
          password.clearError();
          remove.mutate(
            { assignmentId: assignment.id, password: password.activePassword },
            {
              onError: (cause) => password.handlePasswordError(cause, 'Could not remove the file.'),
            },
          );
        },
      },
    ]);
  }

  function confirmSubmit() {
    if (needsPassword && !password.activePassword) {
      setActionError('Unlock the assignment with its password before submitting.');
      return;
    }
    Alert.alert('Submit this file?', 'You cannot replace your file after submitting.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Submit',
        onPress: () => {
          setActionError('');
          password.clearError();
          submit.mutate(
            { assignmentId: assignment.id, password: password.activePassword },
            {
              onError: (cause) => password.handlePasswordError(cause, 'Could not submit the file.'),
            },
          );
        },
      },
    ]);
  }

  const errorMessage = actionError || password.error || '';

  return (
    <Card className="p-4">
      <View className="flex-row items-start justify-between gap-3">
        <AppText className="flex-1 text-base font-semibold" numberOfLines={2}>
          {assignment.title}
        </AppText>
        <Badge label={badgeLabel} tone={badgeTone} />
      </View>

      {assignment.description ? (
        <AppText variant="caption" className="mt-1" numberOfLines={2}>
          {assignment.description}
        </AppText>
      ) : null}

      <View className="mt-2 flex-row flex-wrap items-center gap-2">
        <Badge
          label={assignment.dueAt ? `Due ${formatDate(assignment.dueAt)}` : 'No due date'}
          tone={expired ? 'destructive' : 'warning'}
        />
        {assignment.subjectName ? <Badge label={assignment.subjectName} tone="primary" /> : null}
      </View>

      {assignment.instructionFileUrl ? (
        <View className="mt-3">
          <Button
            label={assignment.instructionFileTitle || 'Teacher file'}
            variant="secondary"
            size="sm"
            onPress={() => void WebBrowser.openBrowserAsync(assignment.instructionFileUrl ?? '')}
            icon={<Ionicons name="attach" size={15} color={colors.foreground} />}
          />
        </View>
      ) : (
        <AppText variant="caption" className="mt-3">
          No teacher file was uploaded for this assignment.
        </AppText>
      )}

      {unlockRequired ? (
        <View className="mt-3 gap-2">
          <Field
            label="Assignment password"
            value={password.input}
            onChangeText={password.setInput}
            placeholder="Ask your instructor"
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
            editable={!password.busy}
            error={errorMessage || undefined}
          />
          <Button
            label={password.busy ? 'Unlocking…' : 'Unlock'}
            fullWidth
            loading={password.busy}
            onPress={() => void password.unlock()}
            icon={<Ionicons name="lock-open" size={15} color={colors.primaryForeground} />}
          />
        </View>
      ) : null}

      {needsPassword && !locked && isUnlocked ? (
        <View className="mt-3 flex-row items-center justify-between gap-2">
          <AppText className="text-xs font-semibold text-success">Unlocked</AppText>
          <Button label="Lock" variant="ghost" size="sm" onPress={password.lock} />
        </View>
      ) : null}

      {submitted ? (
        <AppText className="mt-3 text-xs text-success">
          Submitted{submission?.submittedAt ? ` ${formatDate(submission.submittedAt)}` : ''}.
        </AppText>
      ) : expired ? (
        <AppText className="mt-3 text-xs text-destructive">
          This assignment is past its due time. Uploads are closed.
        </AppText>
      ) : (
        <View className="mt-3 gap-2">
          <Button
            label={
              busy || upload.isPending
                ? 'Uploading…'
                : hasFile
                  ? 'Replace your file'
                  : 'Choose safe file'
            }
            variant="secondary"
            fullWidth
            loading={busy || upload.isPending}
            disabled={busy || upload.isPending || (needsPassword && !isUnlocked)}
            onPress={() => void onPickFile()}
            icon={<Ionicons name="cloud-upload-outline" size={16} color={colors.foreground} />}
          />
          <AppText variant="caption">
            Safe files only, up to 50 MB. Programs and scripts are not allowed. PDF, image and video
            files open directly from your submission link.
          </AppText>
        </View>
      )}

      {errorMessage ? (
        <AppText className="mt-3 rounded-xl bg-destructive-soft px-3 py-2 text-xs text-destructive">
          {errorMessage}
        </AppText>
      ) : null}

      {query.isLoading ? (
        <AppText variant="caption" className="mt-3">
          Loading your submission…
        </AppText>
      ) : query.isError ? (
        <AppText className="mt-3 text-xs text-destructive">
          Could not load your submission. Pull to refresh and try again.
        </AppText>
      ) : hasFile && submission ? (
        <View className="mt-3 gap-2 rounded-xl border border-border p-3">
          <View className="flex-row items-center gap-2">
            <Ionicons name="document-attach-outline" size={16} color={colors.mutedForeground} />
            <AppText className="flex-1 text-sm font-medium" numberOfLines={1}>
              {submission.fileName}
            </AppText>
            <AppText variant="caption">{formatFileSize(submission.fileSizeBytes)}</AppText>
          </View>
          <View className="flex-row flex-wrap gap-2">
            {submission.fileUrl ? (
              <Button
                label="Open"
                variant="secondary"
                size="sm"
                onPress={() => void WebBrowser.openBrowserAsync(submission.fileUrl ?? '')}
              />
            ) : null}
            {!locked ? (
              <Button
                label={remove.isPending ? 'Removing…' : 'Remove'}
                variant="ghost"
                size="sm"
                loading={remove.isPending}
                disabled={remove.isPending || busy}
                onPress={confirmRemove}
              />
            ) : null}
          </View>
        </View>
      ) : null}

      {!locked && hasFile ? (
        <View className="mt-3">
          <Button
            label={submit.isPending ? 'Submitting…' : 'Submit file'}
            fullWidth
            loading={submit.isPending}
            disabled={submit.isPending || busy}
            onPress={confirmSubmit}
            icon={<Ionicons name="send" size={15} color={colors.primaryForeground} />}
          />
        </View>
      ) : null}
    </Card>
  );
}
