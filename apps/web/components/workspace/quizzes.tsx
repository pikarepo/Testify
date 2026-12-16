'use client';

import { useVerifyAssignmentPassword } from 'app-frontend';
import type { Id } from 'app-shared';
import {
  ArrowRight,
  CalendarClock,
  Check,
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
import {
  assignmentUnlockOwner,
  getAssignmentPassword,
  storeAssignmentPassword,
} from '@/lib/student/assignment-unlock';
import { useMyAttempts, useStudentAssignments } from '@/lib/student/hooks';
import { cn } from '@/lib/utils';
import { PaperUpload } from './paper-upload';
import { scopeHref, useWorkspaceScope } from './scope';
import { AccessGate, Empty, Kpi, KpiRow, Panel, WorkspacePage } from './ui';

export function QuizzesPage() {
  const { access, currentMidtermId, currentMidtermName, needsClass } = useWorkspaceScope();
  const { data: assignments = [], isLoading } = useStudentAssignments(
    currentMidtermId || undefined,
  );
  const { data: attempts = [] } = useMyAttempts(currentMidtermId || undefined);
  const [tab, setTab] = useState<'active' | 'past'>('active');
  const router = useRouter();
  const [unlockId, setUnlockId] = useState('');
  const [password, setPassword] = useState('');
  const [unlockError, setUnlockError] = useState('');
  const [unlockingId, setUnlockingId] = useState<string | null>(null);
  const [paperId, setPaperId] = useState('');
  const verifyPassword = useVerifyAssignmentPassword();
  const owner = assignmentUnlockOwner(access);

  const quizzes = assignments.filter((item) => item.assignmentType !== 'file_assignment');
  const paperQuiz = quizzes.find((item) => item.id === paperId) ?? null;

  const usedFor = (quizId: Id) =>
    attempts.filter(
      (attempt) =>
        attempt.assignmentId === quizId &&
        (attempt.status === 'submitted' || Boolean(attempt.voidedAt)),
    ).length;

  function openQuiz(href: string) {
    router.push(href);
  }

  async function submitPassword(quizId: Id, href: string) {
    const trimmed = password.trim();
    if (!trimmed) {
      setUnlockError('Enter the password your instructor gave you.');
      return;
    }
    setUnlockError('');
    setUnlockingId(quizId);
    try {
      await verifyPassword.mutateAsync({ assignmentId: quizId, password: trimmed });
      storeAssignmentPassword(owner, quizId, trimmed);
      setPassword('');
      setUnlockId('');
      openQuiz(href);
    } catch (cause) {
      setUnlockError(cause instanceof Error ? cause.message : 'Could not unlock this quiz.');
    } finally {
      setUnlockingId(null);
    }
  }

  if (access.loading) {
    return (
      <WorkspacePage
        icon={Target}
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

  const active = quizzes.filter((quiz) => quiz.isActive);
  const past = quizzes.filter((quiz) => !quiz.isActive);
  const rows = tab === 'active' ? active : past;

  return (
    <WorkspacePage
      icon={Target}
      title="Quizzes"
      description="Timed quizzes from your instructor. You may start at any time until the attempts your instructor set are used."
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
          value={active.filter((q) => q.dueAt).length}
          icon={CalendarClock}
          tone="warning"
          loading={isLoading}
        />
        <Kpi label="Closed" value={past.length} icon={Check} tone="success" loading={isLoading} />
        <Kpi
          label="Total"
          value={quizzes.length}
          icon={GraduationCap}
          tone="muted"
          loading={isLoading}
        />
      </KpiRow>

      <Panel
        title="Your quizzes"
        description="A timed attempt saves as you go and can be resumed. Questions may include images."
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
              icon={Target}
              title={tab === 'active' ? 'No active quizzes.' : 'No closed quizzes.'}
              description="When your instructor assigns a quiz it appears here with its due date and attempt count."
            />
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((quiz) => {
              const used = usedFor(quiz.id);
              const max = quiz.maxAttempts ?? null;
              const left = max == null ? null : Math.max(0, max - used);
              const href = `${scopeHref('/test', {
                subjectIds: [quiz.subjectId],
                midtermId: quiz.midtermId ?? currentMidtermId,
              })}&quizId=${encodeURIComponent(quiz.id)}`;
              const alreadyUnlocked = Boolean(getAssignmentPassword(owner, quiz.id));
              const locked = Boolean(quiz.requiresPassword) && !alreadyUnlocked;
              return (
                <li key={quiz.id} className="min-w-0 px-4 py-3">
                  <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate t-body font-medium" title={quiz.title}>
                        {quiz.title}
                      </p>
                      <p className="mt-0.5 line-clamp-2 t-meta text-muted-foreground">
                        {quiz.description || 'No description provided.'}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      {quiz.paperUploadEnabled && quiz.isActive ? (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-9 min-h-11 sm:min-h-9 px-2.5 text-fluid-2xs"
                          aria-expanded={paperId === quiz.id}
                          onClick={() => setPaperId((cur) => (cur === quiz.id ? '' : quiz.id))}
                        >
                          <FileUp aria-hidden /> Paper
                        </Button>
                      ) : null}
                      <Link
                        href={href}
                        onClick={(event) => {
                          if (!locked) return;
                          event.preventDefault();
                          setUnlockId(quiz.id);
                          setPassword('');
                          setUnlockError('');
                        }}
                        className={cn(
                          buttonVariants({ size: 'sm' }),
                          'h-9 min-h-11 sm:min-h-9 shrink-0 px-2.5 text-fluid-2xs',
                        )}
                      >
                        {locked ? <LockKeyhole aria-hidden /> : null}
                        Open <ArrowRight aria-hidden />
                      </Link>
                    </div>
                  </div>
                  {unlockId === quiz.id ? (
                    <form
                      className="mt-2 flex flex-wrap items-end gap-2"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void submitPassword(quiz.id, href);
                      }}
                    >
                      <label
                        htmlFor={`quiz-password-${quiz.id}`}
                        className="min-w-44 flex-1 space-y-1"
                      >
                        <span className="text-xs text-muted-foreground">Quiz password</span>
                        <Input
                          id={`quiz-password-${quiz.id}`}
                          type="password"
                          autoComplete="off"
                          value={password}
                          onChange={(event) => setPassword(event.target.value)}
                          placeholder="Enter the password"
                        />
                      </label>
                      <Button
                        type="submit"
                        size="sm"
                        className="min-h-10"
                        disabled={unlockingId === quiz.id}
                      >
                        {unlockingId === quiz.id ? 'Unlocking…' : 'Unlock'}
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
                  {unlockId === quiz.id && unlockError ? (
                    <p role="alert" className="mt-1 text-sm text-destructive">
                      {unlockError}
                    </p>
                  ) : null}
                  <div className="mt-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 t-meta text-muted-foreground">
                    <span>{quiz.questionCount} questions</span>
                    <span aria-hidden>·</span>
                    <span>{quiz.dueAt ? `Due ${formatDate(quiz.dueAt)}` : 'No due date'}</span>
                    <span aria-hidden>·</span>
                    <span>{quiz.isActive ? 'Open' : 'Closed'}</span>
                    <span aria-hidden>·</span>
                    <span>
                      {max == null
                        ? 'Attempts: standard limit'
                        : `Attempts left: ${left} of ${max}`}
                    </span>
                    <span aria-hidden>·</span>
                    <span>{quiz.isMarked ? 'Marked' : 'Unmarked'}</span>
                    {quiz.requiresPassword ? (
                      <>
                        <span aria-hidden>·</span>
                        <span className="inline-flex items-center gap-1">
                          <LockKeyhole className="size-3" aria-hidden /> Password
                        </span>
                      </>
                    ) : null}
                    {quiz.paperUploadEnabled ? (
                      <>
                        <span aria-hidden>·</span>
                        <span>Paper upload</span>
                      </>
                    ) : null}
                  </div>
                  {max != null && left === 0 && quiz.isActive ? (
                    <p className="mt-1 text-sm text-destructive">
                      You used all attempts for this quiz.
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      {paperQuiz ? <PaperUpload assignment={paperQuiz} owner={owner} /> : null}
    </WorkspacePage>
  );
}
