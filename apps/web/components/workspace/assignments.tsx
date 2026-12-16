'use client';

import {
  HttpError,
  useDeleteAssignmentFile,
  useMyPaperSubmission,
  useSubmitFileAssignment,
  useUploadAssignmentFile,
  useVerifyAssignmentPassword,
} from 'app-frontend';
import type { QuizAssignment } from 'app-shared';
import {
  CalendarClock,
  Check,
  ClipboardList,
  LockKeyhole,
  Paperclip,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { UploadProgress } from '@/components/ui/upload-progress';
import { formatDate } from '@/lib/format';
import {
  assignmentUnlockOwner,
  clearAssignmentPassword,
  getAssignmentPassword,
  storeAssignmentPassword,
} from '@/lib/student/assignment-unlock';
import { useStudentAssignments } from '@/lib/student/hooks';
import { ensureZipFile } from '@/lib/zip';
import { useWorkspaceScope } from './scope';
import { AccessGate, Empty, Kpi, KpiRow, Panel, WorkspacePage } from './ui';

function isExpired(assignment: QuizAssignment): boolean {
  return assignment.dueAt != null && new Date(assignment.dueAt).getTime() < Date.now();
}

function formatBytes(size: number | null | undefined): string {
  if (size == null) return '';
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function FileAssignmentCard({ assignment, owner }: { assignment: QuizAssignment; owner: string }) {
  const query = useMyPaperSubmission(assignment.id);
  const upload = useUploadAssignmentFile();
  const remove = useDeleteAssignmentFile();
  const submit = useSubmitFileAssignment();
  const verifyPassword = useVerifyAssignmentPassword();
  const [password, setPassword] = useState('');
  const [unlocked, setUnlocked] = useState(() =>
    Boolean(getAssignmentPassword(owner, assignment.id)),
  );
  const [unlockBusy, setUnlockBusy] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  const submission = query.data ?? null;
  const submitted = submission?.status === 'submitted';
  const expired = isExpired(assignment);
  const locked = submitted || expired;

  let badgeVariant: 'success' | 'destructive' | 'muted' = 'muted';
  if (submitted) {
    badgeVariant = 'success';
  } else if (expired) {
    badgeVariant = 'destructive';
  }

  let badgeLabel = 'Not submitted';
  if (submitted) {
    badgeLabel = 'Submitted';
  } else if (expired) {
    badgeLabel = 'Expired';
  } else if (submission?.fileName) {
    badgeLabel = 'Draft';
  }
  const needsPassword = Boolean(assignment.requiresPassword);
  const savedPassword = getAssignmentPassword(owner, assignment.id);
  const isUnlocked = !needsPassword || Boolean(savedPassword) || unlocked;
  const activePassword =
    savedPassword ?? (isUnlocked && password.trim() ? password.trim() : undefined);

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

  async function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError('');
    if (needsPassword && !savedPassword) {
      setError('Unlock the assignment with its password before uploading.');
      return;
    }
    setBusy(true);
    setUploadProgress(0);
    try {
      const prepared = await ensureZipFile(file);
      await upload.mutateAsync({
        assignmentId: assignment.id,
        file: prepared,
        password: activePassword,
        onProgress: (loaded, total) => setUploadProgress(total > 0 ? (loaded / total) * 100 : 0),
      });
    } catch (cause) {
      handlePasswordError(cause, 'Could not upload the file.');
    } finally {
      setBusy(false);
      setUploadProgress(null);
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
      handlePasswordError(cause, 'Could not submit the file.');
    }
  }

  return (
    <li className="min-w-0 px-4 py-4">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate t-body font-medium" title={assignment.title}>
            {assignment.title}
          </p>
          <p className="mt-0.5 line-clamp-2 t-meta text-muted-foreground">
            {assignment.description || 'No description provided.'}
          </p>
        </div>
        <Badge variant={badgeVariant} size="sm">
          {badgeLabel}
        </Badge>
      </div>

      <div className="mt-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 t-meta text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <CalendarClock className="size-3" aria-hidden />
          {assignment.dueAt ? `Due ${formatDate(assignment.dueAt)}` : 'No due date'}
        </span>
        {assignment.subjectName ? <span>{assignment.subjectName}</span> : null}
        {assignment.isActive ? <span>Open</span> : <span>Closed</span>}
      </div>

      {assignment.instructionFileUrl ? (
        <p className="mt-3">
          <a
            href={assignment.instructionFileUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-fluid-2xs font-medium text-primary"
          >
            <Paperclip className="size-3.5" aria-hidden />
            {assignment.instructionFileTitle || 'Teacher file'}
          </a>
        </p>
      ) : (
        <p className="mt-3 t-meta text-muted-foreground">
          No teacher file was uploaded for this assignment.
        </p>
      )}

      <div className="mt-3 space-y-3">
        {needsPassword && !locked && !savedPassword ? (
          <form
            className="flex max-w-sm flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void unlock();
            }}
          >
            <div className="min-w-44 flex-1 space-y-2">
              <Label htmlFor={`file-password-${assignment.id}`}>Assignment password</Label>
              <Input
                id={`file-password-${assignment.id}`}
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
        {needsPassword && !locked && savedPassword ? (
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
            <Check className="size-4" aria-hidden />
            Submitted{submission?.submittedAt ? ` ${formatDate(submission.submittedAt)}` : ''}.
          </p>
        ) : expired ? (
          <p className="text-sm text-destructive">
            This assignment is past its due time. Uploads are closed.
          </p>
        ) : (
          <div className="space-y-2">
            <Label htmlFor={`file-upload-${assignment.id}`}>
              {submission?.fileName ? 'Replace your file' : 'Submit one safe file'}
            </Label>
            <input
              id={`file-upload-${assignment.id}`}
              type="file"
              accept=".pdf,.docx,.xlsx,.pptx,.doc,.xls,.ppt,.odt,.png,.jpg,.jpeg,.webp,.gif,.txt,.csv,.rtf,.mp3,.wav,.mp4,.mov,.webm,.zip"
              onChange={(event) => void onFile(event)}
              disabled={busy || upload.isPending || (needsPassword && !savedPassword)}
              className="block w-full max-w-md"
            />
            <UploadProgress
              value={uploadProgress}
              label="Compressing and uploading file…"
              className="max-w-md"
            />
            <p className="text-sm text-muted-foreground">
              Safe files only, up to 50 MB. Programs and scripts are not allowed. Files that are not
              ZIP archives are compressed to ZIP locally before upload.
            </p>
          </div>
        )}

        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}

        {query.isLoading ? (
          <div className="h-10 animate-pulse rounded-lg bg-muted" />
        ) : submission?.fileName ? (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border px-3 py-2.5">
            <Upload className="size-4 text-muted-foreground" aria-hidden />
            <span className="min-w-0 flex-1 truncate text-sm font-medium">
              {submission.fileName}
            </span>
            <span className="text-xs text-muted-foreground">
              {formatBytes(submission.fileSizeBytes)}
            </span>
            {submission.fileUrl ? (
              <a
                href={submission.fileUrl}
                target="_blank"
                rel="noreferrer"
                className="text-sm font-medium text-primary"
              >
                Open
              </a>
            ) : null}
            {!locked ? (
              <Button
                variant="ghost"
                size="sm"
                disabled={remove.isPending || busy}
                onClick={() => {
                  if (window.confirm('Remove this file?')) {
                    remove.mutate(
                      { assignmentId: assignment.id, password: activePassword },
                      {
                        onError: (cause) =>
                          handlePasswordError(cause, 'Could not remove the file.'),
                      },
                    );
                  }
                }}
              >
                <Trash2 aria-hidden /> Remove
              </Button>
            ) : null}
          </div>
        ) : null}

        {!locked && submission?.fileName ? (
          <Button onClick={() => void onSubmit()} disabled={submit.isPending || busy}>
            <Send aria-hidden /> {submit.isPending ? 'Submitting…' : 'Submit file'}
          </Button>
        ) : null}
      </div>
    </li>
  );
}

export function AssignmentsPage() {
  const { access, currentMidtermId, currentMidtermName, needsClass } = useWorkspaceScope();
  const { data: assignments = [], isLoading } = useStudentAssignments(
    currentMidtermId || undefined,
  );
  const files = assignments.filter((item) => item.assignmentType === 'file_assignment');
  const open = files.filter((item) => item.isActive && !isExpired(item));
  const expired = files.filter((item) => !item.isActive || isExpired(item));

  if (access.loading) {
    return (
      <WorkspacePage
        icon={ClipboardList}
        title="Loading workspace"
        description="Checking your class access…"
      >
        <div className="space-y-3">
          <div className="h-24 animate-pulse rounded-2xl bg-muted" />
          <div className="h-40 animate-pulse rounded-2xl bg-muted" />
        </div>
      </WorkspacePage>
    );
  }

  if (needsClass) {
    return (
      <AccessGate
        title="Class access required"
        description="Verify your class enrollment code to see file assignments for your class."
        action="class"
      />
    );
  }

  return (
    <WorkspacePage
      icon={ClipboardList}
      title="Assignments"
      description="File assignments from your instructor. Download the teacher file, upload your safe file, and submit before the due time."
      meta={
        <span className="rounded-full bg-primary-soft px-2.5 py-0.5 font-medium text-primary">
          {currentMidtermName}
        </span>
      }
    >
      <KpiRow>
        <Kpi label="Open" value={open.length} icon={ClipboardList} loading={isLoading} />
        <Kpi
          label="Expired or closed"
          value={expired.length}
          icon={CalendarClock}
          tone="warning"
          loading={isLoading}
        />
        <Kpi label="Total" value={files.length} icon={Check} tone="muted" loading={isLoading} />
      </KpiRow>

      <Panel
        title="Your file assignments"
        description="One safe file per assignment. You can replace it until you submit."
        count={files.length}
        flush
      >
        {isLoading ? (
          <div className="card-body space-y-2">
            {[0, 1].map((key) => (
              <div key={key} className="h-24 animate-pulse rounded-lg bg-muted" />
            ))}
          </div>
        ) : files.length === 0 ? (
          <div className="card-body">
            <Empty
              icon={ClipboardList}
              title="No file assignments yet."
              description="When your instructor posts a file assignment for your class, it appears here with its due time."
            />
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {files.map((assignment) => (
              <FileAssignmentCard
                key={assignment.id}
                assignment={assignment}
                owner={assignmentUnlockOwner(access)}
              />
            ))}
          </ul>
        )}
      </Panel>
    </WorkspacePage>
  );
}
