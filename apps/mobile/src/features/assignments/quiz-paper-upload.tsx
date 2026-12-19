import { Ionicons } from '@expo/vector-icons';
import {
  useDeletePaperPage,
  useMyPaperSubmission,
  useSubmitPaper,
  useUploadPaperPage,
} from 'app-frontend';
import type { QuizAssignment } from 'app-shared';
import { useState } from 'react';
import { Alert, Image, View } from 'react-native';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/input';
import { AppText } from '@/components/ui/text';
import { useAssignmentPassword } from '@/hooks/use-assignment-password';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { formatDate } from '@/lib/format';
import { pickPaperPageFiles } from '@/lib/mobile-file-picker';

/**
 * Written-paper delivery for quizzes that accept page photos, matching the web
 * PaperUpload panel: unlock when required, add pages, remove drafts, then
 * submit the set. Submitted pages are locked and show the instructor mark
 * count.
 */
export function QuizPaperUpload({
  assignment,
  owner,
}: {
  assignment: QuizAssignment;
  owner: string;
}) {
  const colors = useThemeColors();
  const query = useMyPaperSubmission(assignment.id);
  const upload = useUploadPaperPage();
  const remove = useDeletePaperPage();
  const submit = useSubmitPaper();
  const password = useAssignmentPassword(assignment.id, assignment.requiresPassword, owner);

  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');

  const submission = query.data ?? null;
  const pages = submission?.pages ?? [];
  const submitted = submission?.status === 'submitted';
  const needsPassword = password.needsPassword;
  const unlockRequired = needsPassword && !submitted && !password.isUnlocked;

  async function onAddPages() {
    if (needsPassword && !password.activePassword) {
      setActionError('Unlock the assignment with its password before uploading.');
      return;
    }
    const picked = await pickPaperPageFiles();
    if (picked.length === 0) return;
    setActionError('');
    password.clearError();
    setBusy(true);
    try {
      for (const page of picked) {
        await upload.mutateAsync({
          assignmentId: assignment.id,
          file: page.file,
          password: password.activePassword,
        });
      }
    } catch (cause) {
      password.handlePasswordError(cause, 'Could not upload the page.');
    } finally {
      setBusy(false);
    }
  }

  function confirmRemovePage(pageId: string) {
    Alert.alert('Remove this page?', 'You can add another page before submitting.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          setActionError('');
          password.clearError();
          remove.mutate(
            {
              assignmentId: assignment.id,
              pageId,
              password: password.activePassword,
            },
            {
              onError: (cause) => password.handlePasswordError(cause, 'Could not remove the page.'),
            },
          );
        },
      },
    ]);
  }

  function onSubmitPaper() {
    if (needsPassword && !password.activePassword) {
      setActionError('Unlock the assignment with its password before submitting.');
      return;
    }
    Alert.alert('Submit this paper?', 'You cannot change the pages after submitting.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Submit',
        onPress: () => {
          setActionError('');
          password.clearError();
          submit.mutate(
            { assignmentId: assignment.id, password: password.activePassword },
            {
              onError: (cause) =>
                password.handlePasswordError(cause, 'Could not submit the paper.'),
            },
          );
        },
      },
    ]);
  }

  const errorMessage = actionError || password.error || '';

  return (
    <Card className="mt-3 p-4">
      <View className="flex-row items-start justify-between gap-3">
        <View className="flex-1">
          <AppText className="text-sm font-semibold">Paper: {assignment.title}</AppText>
          <AppText variant="caption" className="mt-0.5">
            {assignment.isMarked
              ? 'Upload a photo of each written page. Your instructor marks mistakes directly on the images.'
              : 'Upload a photo of each written page. This assignment is unmarked; marks are feedback only.'}
          </AppText>
        </View>
        <Badge label={submitted ? 'Submitted' : 'Draft'} tone={submitted ? 'success' : 'neutral'} />
      </View>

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
          />
        </View>
      ) : null}

      {needsPassword && !submitted && password.isUnlocked ? (
        <View className="mt-3 flex-row items-center justify-between gap-2">
          <AppText className="text-xs font-semibold text-success">Unlocked</AppText>
          <Button label="Lock" variant="ghost" size="sm" onPress={password.lock} />
        </View>
      ) : null}

      {submitted ? (
        <AppText className="mt-3 text-xs text-success">
          Submitted{submission?.submittedAt ? ` ${formatDate(submission.submittedAt)}` : ''}. Your
          instructor can now mark your pages.
        </AppText>
      ) : (
        <View className="mt-3 gap-2">
          <Button
            label={busy || upload.isPending ? 'Uploading…' : 'Add page photos'}
            variant="secondary"
            fullWidth
            loading={busy || upload.isPending}
            disabled={busy || upload.isPending || (needsPassword && !password.isUnlocked)}
            onPress={() => void onAddPages()}
            icon={<Ionicons name="images-outline" size={16} color={colors.foreground} />}
          />
          <AppText variant="caption">
            PNG, JPEG, WebP or GIF, up to 10 MB each. You can add up to 30 pages.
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
          Loading your pages…
        </AppText>
      ) : query.isError ? (
        <AppText className="mt-3 text-xs text-destructive">
          Could not load your pages. Pull to refresh and try again.
        </AppText>
      ) : pages.length === 0 ? (
        <AppText variant="caption" className="mt-3">
          No pages uploaded yet. Photograph every page of your written answer, then submit the set.
        </AppText>
      ) : (
        <View className="mt-3 gap-3">
          {pages.map((page) => {
            const markCount = page.annotations.strokes.length;
            return (
              <View key={page.id} className="gap-2 rounded-xl border border-border p-2.5">
                {page.url ? (
                  <Image
                    source={{ uri: page.url }}
                    accessibilityLabel={`Your page ${page.pageIndex + 1}`}
                    className="h-44 w-full rounded-lg"
                    resizeMode="contain"
                  />
                ) : (
                  <AppText variant="caption" className="py-6 text-center">
                    This page image is no longer available.
                  </AppText>
                )}
                <View className="flex-row items-center justify-between gap-2">
                  <View className="flex-1 flex-row flex-wrap items-center gap-2">
                    <Badge label={`Page ${page.pageIndex + 1}`} tone="neutral" />
                    <AppText variant="caption">
                      {markCount > 0
                        ? `${markCount} instructor mark${markCount === 1 ? '' : 's'}`
                        : 'No marks yet'}
                    </AppText>
                  </View>
                  {!submitted ? (
                    <Button
                      label={remove.isPending ? 'Removing…' : 'Remove'}
                      variant="ghost"
                      size="sm"
                      disabled={remove.isPending || busy}
                      onPress={() => confirmRemovePage(page.id)}
                    />
                  ) : null}
                </View>
              </View>
            );
          })}
        </View>
      )}

      {!submitted ? (
        <View className="mt-3">
          <Button
            label={submit.isPending ? 'Submitting…' : 'Submit paper'}
            fullWidth
            loading={submit.isPending}
            disabled={submit.isPending || busy || pages.length === 0}
            onPress={onSubmitPaper}
            icon={
              <Ionicons
                name="checkmark-circle-outline"
                size={16}
                color={colors.primaryForeground}
              />
            }
          />
        </View>
      ) : null}
    </Card>
  );
}
