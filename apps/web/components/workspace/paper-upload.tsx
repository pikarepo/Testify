'use client';

import {
  useDeletePaperPage,
  useMyPaperSubmission,
  useSubmitPaper,
  useUploadPaperPage,
} from 'app-frontend';
import type { QuizAssignment } from 'app-shared';
import { CheckCircle2, Loader2, Trash2, Upload } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { StrokeOverlay } from '@/components/paper/stroke-overlay';
import { Empty, Panel } from '@/components/workspace/ui';
import { formatDate } from '@/lib/format';

/**
 * Non-MCQ delivery: photograph each written page and submit the set. Once
 * submitted the pages are locked; instructor ink appears on top of them.
 */
export function PaperUpload({ assignment }: { assignment: QuizAssignment }) {
  const query = useMyPaperSubmission(assignment.id);
  const upload = useUploadPaperPage();
  const remove = useDeletePaperPage();
  const submit = useSubmitPaper();

  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submission = query.data ?? null;
  const pages = submission?.pages ?? [];
  const submitted = submission?.status === 'submitted';
  const needsPassword = Boolean(assignment.requiresPassword);

  async function onFiles(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;
    setError('');
    if (needsPassword && !password.trim()) {
      setError('Enter the assignment password before uploading.');
      return;
    }
    setBusy(true);
    try {
      for (const file of files) {
        await upload.mutateAsync({
          assignmentId: assignment.id,
          file,
          password: password.trim() || undefined,
        });
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not upload the page.');
    } finally {
      setBusy(false);
    }
  }

  async function onSubmit() {
    setError('');
    if (needsPassword && !password.trim()) {
      setError('Enter the assignment password before submitting.');
      return;
    }
    try {
      await submit.mutateAsync({
        assignmentId: assignment.id,
        password: password.trim() || undefined,
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not submit the paper.');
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
        {needsPassword ? (
          <div className="max-w-sm space-y-2">
            <Label htmlFor={`paper-password-${assignment.id}`}>Assignment password</Label>
            <Input
              id={`paper-password-${assignment.id}`}
              type="password"
              autoComplete="off"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Ask your instructor"
              disabled={submitted}
            />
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
              disabled={busy || upload.isPending}
              className="block w-full cursor-pointer rounded-xl border border-input bg-surface px-3 py-2 text-sm shadow-2xs file:mr-3 file:rounded-lg file:border-0 file:bg-primary-soft file:px-2.5 file:py-1 file:text-sm file:font-medium file:text-primary focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/20"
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
                    // eslint-disable-next-line @next/next/no-img-element -- signed local storage URL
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
                            { assignmentId: assignment.id, pageId: page.id },
                            {
                              onError: (cause) =>
                                setError(
                                  cause instanceof Error
                                    ? cause.message
                                    : 'Could not remove the page.',
                                ),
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
