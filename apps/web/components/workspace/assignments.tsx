'use client';

import {
  ArrowRight,
  CalendarClock,
  Check,
  ClipboardList,
  FileUp,
  GraduationCap,
  LockKeyhole,
  Target,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatDate } from '@/lib/format';
import { useStudentAssignments } from '@/lib/student/hooks';
import { cn } from '@/lib/utils';
import { PaperUpload } from './paper-upload';
import { scopeHref, useWorkspaceScope } from './scope';
import { AccessGate, Empty, Kpi, KpiRow, Panel, WorkspacePage } from './ui';

export function AssignmentsPage() {
  const { access, currentMidtermId, currentMidtermName, needsClass } = useWorkspaceScope();
  const { data: assignments = [], isLoading } = useStudentAssignments(
    currentMidtermId || undefined,
  );
  const [tab, setTab] = useState<'active' | 'past'>('active');
  const router = useRouter();
  const [unlockId, setUnlockId] = useState('');
  const [password, setPassword] = useState('');
  const [unlockError, setUnlockError] = useState('');
  const [paperAssignmentId, setPaperAssignmentId] = useState('');

  const paperAssignment = assignments.find((item) => item.id === paperAssignmentId) ?? null;

  function openAssignment(href: string) {
    router.push(href);
  }

  function submitPassword(assignmentId: string, href: string) {
    if (!password.trim()) {
      setUnlockError('Enter the password your instructor gave you.');
      return;
    }
    try {
      window.sessionStorage.setItem(`go-quiz:assignment-password:${assignmentId}`, password.trim());
    } catch {
      // Storage may be blocked; the API will still ask for the password.
    }
    setUnlockError('');
    setPassword('');
    setUnlockId('');
    openAssignment(href);
  }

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
        description="Verify your class enrollment code to see quizzes assigned to your class."
        action="class"
      />
    );
  }

  const active = assignments.filter((assignment) => assignment.isActive);
  const past = assignments.filter((assignment) => !assignment.isActive);
  const rows = tab === 'active' ? active : past;
  const dueSoon = active.filter((assignment) => assignment.dueAt).length;

  return (
    <WorkspacePage
      icon={ClipboardList}
      title="Assignments"
      description="Quizzes your instructor assigned, newest first."
      meta={
        <span className="rounded-full bg-primary-soft px-2.5 py-0.5 font-medium text-primary">
          {currentMidtermName}
        </span>
      }
    >
      <KpiRow>
        <Kpi label="Active" value={active.length} icon={Target} loading={isLoading} />
        <Kpi
          label="With a due date"
          value={dueSoon}
          icon={CalendarClock}
          tone="warning"
          loading={isLoading}
        />
        <Kpi
          label="Completed / closed"
          value={past.length}
          icon={Check}
          tone="success"
          loading={isLoading}
        />
        <Kpi
          label="Total"
          value={assignments.length}
          icon={GraduationCap}
          tone="muted"
          loading={isLoading}
        />
      </KpiRow>

      <Panel
        title="Your quizzes"
        description="A graded attempt is saved as you go and can be resumed."
        count={rows.length}
        flush
        actions={
          <div className="flex rounded-lg border border-border p-0.5">
            {(['active', 'past'] as const).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setTab(value)}
                aria-pressed={tab === value}
                className={cn(
                  'rounded-lg px-2.5 py-1 text-fluid-2xs font-medium capitalize transition-colors',
                  tab === value
                    ? 'bg-primary-soft text-primary'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {value}
              </button>
            ))}
          </div>
        }
      >
        {isLoading ? (
          <div className="card-body space-y-2">
            {[0, 1, 2].map((key) => (
              <div key={key} className="h-14 animate-pulse rounded-lg bg-muted" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <div className="card-body">
            <Empty
              icon={ClipboardList}
              title={tab === 'active' ? 'No active assignments.' : 'No closed assignments.'}
              description="When your instructor assigns a quiz it appears here with its due date."
            />
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((assignment) => (
              <li key={assignment.id} className="min-w-0 px-4 py-3">
                <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate t-body font-medium" title={assignment.title}>
                      {assignment.title}
                    </p>
                    <p className="mt-0.5 line-clamp-2 t-meta text-muted-foreground">
                      {assignment.description || 'No description provided.'}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    {assignment.paperUploadEnabled && assignment.isActive ? (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-9 min-h-11 sm:min-h-9 px-2.5 text-fluid-2xs"
                        aria-expanded={paperAssignmentId === assignment.id}
                        onClick={() =>
                          setPaperAssignmentId((current) =>
                            current === assignment.id ? '' : assignment.id,
                          )
                        }
                      >
                        <FileUp aria-hidden /> Paper
                      </Button>
                    ) : null}
                    {(() => {
                      const href =
                        scopeHref('/test', {
                          subjectIds: [assignment.subjectId],
                          midtermId: assignment.midtermId ?? currentMidtermId,
                        }) + `&assignmentId=${encodeURIComponent(assignment.id)}`;
                      return (
                        <Link
                          href={href}
                          onClick={(event) => {
                            if (!assignment.requiresPassword) return;
                            event.preventDefault();
                            setUnlockId(assignment.id);
                            setPassword('');
                            setUnlockError('');
                          }}
                          className={cn(
                            buttonVariants({ size: 'sm' }),
                            'h-9 min-h-11 sm:min-h-9 shrink-0 px-2.5 text-fluid-2xs',
                          )}
                        >
                          {assignment.requiresPassword ? <LockKeyhole aria-hidden /> : null}
                          Open <ArrowRight aria-hidden />
                        </Link>
                      );
                    })()}
                  </div>
                </div>
                {unlockId === assignment.id ? (
                  <form
                    className="mt-2 flex flex-wrap items-end gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const href =
                        scopeHref('/test', {
                          subjectIds: [assignment.subjectId],
                          midtermId: assignment.midtermId ?? currentMidtermId,
                        }) + `&assignmentId=${encodeURIComponent(assignment.id)}`;
                      submitPassword(assignment.id, href);
                    }}
                  >
                    <label
                      htmlFor={`assignment-password-${assignment.id}`}
                      className="min-w-44 flex-1 space-y-1"
                    >
                      <span className="text-xs text-muted-foreground">Assignment password</span>
                      <Input
                        id={`assignment-password-${assignment.id}`}
                        type="password"
                        autoComplete="off"
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        placeholder="Enter the password"
                      />
                    </label>
                    <Button type="submit" size="sm" className="min-h-10">
                      Unlock
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="min-h-10"
                      onClick={() => {
                        setUnlockId('');
                        setPassword('');
                        setUnlockError('');
                      }}
                    >
                      Cancel
                    </Button>
                  </form>
                ) : null}
                {unlockId === assignment.id && unlockError ? (
                  <p role="alert" className="mt-1 text-sm text-destructive">
                    {unlockError}
                  </p>
                ) : null}
                <div className="mt-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 t-meta text-muted-foreground">
                  <span>{assignment.questionCount} questions</span>
                  <span aria-hidden>·</span>
                  <span>
                    {assignment.dueAt ? `Due ${formatDate(assignment.dueAt)}` : 'No due date'}
                  </span>
                  <span aria-hidden>·</span>
                  <span>{assignment.isActive ? 'Open' : 'Closed'}</span>
                  <span aria-hidden>·</span>
                  <span>{assignment.isMarked ? 'Marked' : 'Unmarked'}</span>
                  {assignment.requiresPassword ? (
                    <>
                      <span aria-hidden>·</span>
                      <span className="inline-flex items-center gap-1">
                        <LockKeyhole className="size-3" aria-hidden /> Password
                      </span>
                    </>
                  ) : null}
                  {assignment.paperUploadEnabled ? (
                    <>
                      <span aria-hidden>·</span>
                      <span>Paper upload</span>
                    </>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {paperAssignment ? <PaperUpload assignment={paperAssignment} /> : null}
    </WorkspacePage>
  );
}
