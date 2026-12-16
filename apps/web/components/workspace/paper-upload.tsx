'use client';

import {
  HttpError,
  useDeletePaperPage,
  useMyPaperSubmission,
  useSubmitPaper,
  useUploadPaperPage,
  useVerifyAssignmentPassword,
} from 'app-frontend';
import type { QuizAssignment } from 'app-shared';
import { CheckCircle2, Loader2, LockKeyhole, Trash2, Upload } from 'lucide-react';
import { useState } from 'react';
import { StrokeOverlay } from '@/components/paper/stroke-overlay';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { UploadProgress } from '@/components/ui/upload-progress';
import { Empty, Panel } from '@/components/workspace/ui';
import { formatDate } from '@/lib/format';
import {
  clearAssignmentPassword,
  getAssignmentPassword,
  storeAssignmentPassword,
} from '@/lib/student/assignment-unlock';

/**
 * Non-MCQ delivery: photograph each written page and submit the set. Once
 * submitted the pages are locked; instructor ink appears on top of them.
 */
export function PaperUpload({ assignment, owner }: { assignment: QuizAssignment; owner: string }) {
  const query = useMyPaperSubmission(assignment.id);
  const upload = useUploadPaperPage();
  const remove = useDeletePaperPage();
  const submit = useSubmitPaper();
  const verifyPassword = useVerifyAssignmentPassword();

  const [password, setPassword] = useState('');
  const [unlocked, setUnlocked] = useState(() =>
    Boolean(getAssignmentPassword(owner, assignment.id)),
  );
  const [unlockBusy, setUnlockBusy] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ value: number; label: string } | null>(null);

  const submission = query.data ?? null;
  const pages = submission?.pages ?? [];
  const submitted = submission?.status === 'submitted';
  const needsPassword = Boolean(assignment.requiresPassword);
  const savedPassword = getAssignmentPassword(owner, assignment.id);
  const activePassword =
    savedPassword ?? (unlocked && password.trim() ? password.trim() : undefined);

  function handlePasswordError(cause: unknown, fallback: string) {
    if (cause instanceof HttpError && cause.status === 403) {
      clearAssignmentPassword(owner, assignment.id);
      setUnlocked(false);
    }
    setError(cause instanceof Error ? cause.message : fallback);
  }

  async function unlock() {
    const trimmed = password.trim();
    if (!trimmed) {
      setError('Enter the assignment password.');
      return;
    }
    setError('');
    setUnlockBusy(true);
    try {
      await verifyPassword.mutateAsync({ assignmentId: assignment.id, password: trimmed });
      storeAssignmentPassword(owner, assignment.id, trimmed);
      setUnlocked(true);
      setPassword('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not unlock this assignment.');
    } finally {
      setUnlockBusy(false);
    }
  }

  async function onFiles(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;
    setError('');
    if (needsPassword && !savedPassword) {
      setError('Unlock the assignment with its password before uploading.');
      return;
    }
    setBusy(true);
    try {
      for (const [index, file] of files.entries()) {
        const label = `Uploading page ${index + 1} of ${files.length}…`;
        setProgress({ value: (index / files.length) * 100, label });
        await upload.mutateAsync({
          assignmentId: assignment.id,
          file,
          password: activePassword,
          onProgress: (loaded, total) => {
            const fraction = total > 0 ? loaded / total : 0;
            setProgress({ value: ((index + fraction) / files.length) * 100, label });
          },
        });
      }
    } catch (cause) {
      handlePasswordError(cause, 'Could not upload the page.');
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  async function onSubmit() {
    setError('');
    if (needsPassword && !savedPassword) {
      setError('Unlock the assignment with its password before submitting.');
      return;
    }
    try {
      await submit.mutateAsync({
        assignmentId: assignment.id,
        password: activePassword,
      });
    } catch (cause) {
      handlePasswordError(cause, 'Could not submit the paper.');
    }
  }

  return (
    <Panel
      title={`Paper: ${assignment.title}`}
      description={
        assignment.isMarked
          ? 'Upload a photo of each written page. Your instructor marks mistakes directly on the images.'
          : 'Upload a photo of each written page. This assignment is unmarked; marks are feedback only.'
      }
      count={pages.length}
      actions={
        <Badge variant={submitted ? 'success' : 'muted'} size="sm">
          {submitted ? 'Submitted' : 'Draft'}
        </Badge>
      }
    >
      <div className="space-y-4">
        {needsPassword && !submitted && !savedPassword ? (
          <form
            className="flex max-w-sm flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void unlock();
            }}
          >
            <div className="min-w-44 flex-1 space-y-2">
              <Label htmlFor={`paper-password-${assignment.id}`}>Assignment password</Label>
              <Input
                id={`paper-password-${assignment.id}`}
                type="password"
                autoComplete="off"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Ask your instructor"
              />
            </div>
            <Button type="submit" size="sm" className="min-h-10" disabled={unlockBusy}>
              <LockKeyhole aria-hidden /> {unlockBusy ? 'Unlocking…' : 'Unlock'}
            </Button>
          </form>
        ) : null}
        {needsPassword && !submitted && savedPassword ? (
          <div className="flex flex-wrap items-center gap-2 text-sm text-success">
            <LockKeyhole className="size-3.5" aria-hidden /> Unlocked
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                clearAssignmentPassword(owner, assignment.id);
                setUnlocked(false);
              }}
            >
              Lock
            </Button>
          </div>
        ) : null}

        {submitted ? (
          <p className="flex items-center gap-1.5 text-sm text-success">
            <CheckCircle2 className="size-4" aria-hidden />
            Submitted {submission?.submittedAt ? formatDate(submission.submittedAt) : ''}. Your
            instructor can now mark your pages.
          </p>
        ) : (
          <div className="space-y-2">
            <Label htmlFor={`paper-file-${assignment.id}`}>Add a page photo</Label>
            <input
              id={`paper-file-${assignment.id}`}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              multiple
              capture="environment"
              onChange={(event) => void onFiles(event)}
              disabled={busy || upload.isPending || (needsPassword && !savedPassword)}
              className="block w-full"
            />
            <UploadProgress
              value={progress?.value ?? null}
              label={progress?.label ?? 'Uploading page…'}
              className="max-w-md"
            />
            <p className="text-sm text-muted-foreground">
              PNG, JPEG, WebP or GIF, up to 10 MB each. You can add up to 30 pages.
            </p>
          </div>
        )}

        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}

        {query.isLoading ? (
          <div className="h-24 animate-pulse rounded-xl bg-muted" />
        ) : pages.length === 0 ? (
          <Empty
            icon={Upload}
            title="No pages uploaded yet."
            description="Photograph every page of your written answer, then submit the set."
          />
        ) : (
          <ul className="space-y-3">
            {pages.map((page) => (
              <li key={page.id} className="space-y-2 rounded-xl border border-border p-2.5">
                <div className="relative overflow-hidden rounded-lg border border-border bg-surface-muted">
                  {page.url ? (
                    // biome-ignore lint/performance/noImgElement: signed local storage URL
                    <img
                      src={page.url}
                      alt={`Your page ${page.pageIndex + 1}`}
                      className="block w-full"
                    />
                  ) : (
                    <p className="p-6 text-center text-sm text-muted-foreground">
                      This page image is no longer available.
                    </p>
                  )}
                  <StrokeOverlay strokes={page.annotations.strokes} />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <Badge variant="muted" size="sm">
                      Page {page.pageIndex + 1}
                    </Badge>
                    {page.annotations.strokes.length > 0 ? (
                      <span className="text-primary">
                        {page.annotations.strokes.length} instructor mark
                        {page.annotations.strokes.length === 1 ? '' : 's'}
                      </span>
                    ) : (
                      <span>No marks yet</span>
                    )}
                  </span>
                  {!submitted ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={remove.isPending || busy}
                      onClick={() => {
                        if (window.confirm('Remove this page?')) {
                          remove.mutate(
                            {
                              assignmentId: assignment.id,
                              pageId: page.id,
                              password: activePassword,
                            },
                            {
                              onError: (cause) =>
                                handlePasswordError(cause, 'Could not remove the page.'),
                            },
                          );
                        }
                      }}
                    >
                      <Trash2 /> Remove
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}

        {!submitted ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              onClick={() => void onSubmit()}
              disabled={submit.isPending || busy || pages.length === 0}
            >
              {submit.isPending ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
              {submit.isPending ? 'Submitting…' : 'Submit paper'}
            </Button>
            {busy ? (
              <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" aria-hidden /> Uploading…
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
    </Panel>
  );
}
