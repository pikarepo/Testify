'use client';

import type { ComponentType } from 'react';
import {
  Check,
  Clock3,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { focusRing, StatusPill } from '@/components/workspace/primitives';
import { Empty, Kpi, KpiRow, Panel, WorkspacePage } from '@/components/workspace/ui';
import { formatDate, formatDuration, formatPercent } from '@/lib/format';
import { cn } from '@/lib/utils';
import { QUESTION_KIND_LABELS } from '@/lib/topics';
import { Inbox } from 'lucide-react';
import { useSubmitAttempt } from '@/lib/student/hooks';

type ResultGrade = NonNullable<ReturnType<typeof useSubmitAttempt>['data']>;

export function TestResult({
  grade,
  onReset,
}: {
  grade: ResultGrade | null;
  onReset: () => void;
}) {
  if (!grade) {
    return (
      <WorkspacePage icon={ShieldCheck} title="Test submitted">
        <Panel title="Result unavailable">
          <Empty
            icon={Inbox}
            title="The result could not be displayed."
            description="Open Results to see this attempt."
            action={
              <Button className="h-9 min-h-11 sm:min-h-9 text-fluid-2xs" onClick={onReset}>
                Start another
              </Button>
            }
          />
        </Panel>
      </WorkspacePage>
    );
  }

  return (
    <WorkspacePage
      icon={ShieldCheck}
      title="Test submitted"
      description={`${grade.correctCount} correct · ${formatPercent(grade.percentage)} score`}
      meta={
        <StatusPill tone={grade.percentage >= 50 ? 'success' : 'danger'}>
          {grade.percentage >= 50 ? 'Passed' : 'Below pass mark'}
        </StatusPill>
      }
      actions={
        <Button
          variant="outline"
          className="h-9 min-h-11 sm:min-h-9 text-fluid-2xs"
          onClick={onReset}
        >
          <RotateCcw aria-hidden /> New test
        </Button>
      }
    >
      <KpiRow>
        <Kpi label="Score" value={formatPercent(grade.percentage)} icon={ShieldCheck} />
        <Kpi label="Correct" value={grade.correctCount} icon={Check} tone="success" />
        <Kpi label="Wrong" value={grade.wrongCount} icon={X} tone="danger" />
        <Kpi
          label="Pending review"
          value={grade.pendingReviewCount}
          icon={Clock3}
          tone="warning"
        />
      </KpiRow>

      <Panel title="Accuracy" description={`${grade.gradedCount} auto-graded responses`}>
        <Progress
          value={grade.percentage}
          className="h-2"
          indicatorClassName={grade.percentage >= 50 ? 'bg-success' : 'bg-destructive'}
          label="Test score"
        />
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div>
            <p className="t-label">Questions</p>
            <p className="t-body font-medium tabular-nums">{grade.total}</p>
          </div>
          <div>
            <p className="t-label">Unanswered</p>
            <p className="t-body font-medium tabular-nums">{grade.unansweredCount}</p>
          </div>
          <div>
            <p className="t-label">Duration</p>
            <p className="t-body font-medium tabular-nums">
              {formatDuration(grade.durationSeconds)}
            </p>
          </div>
          <div>
            <p className="t-label">Score</p>
            <p className="t-body font-medium tabular-nums">{Math.round(grade.score)}</p>
          </div>
        </div>
      </Panel>

      <div className="grid min-w-0 items-start gap-3.5 lg:grid-cols-3">
        <Panel title="By concept" count={grade.concepts.length} flush>
          <ul className="divide-y divide-border">
            {grade.concepts.slice(0, 8).map((concept) => (
              <li key={concept.categoryId} className="list-row">
                <div className="flex items-center justify-between gap-2">
                  <p className="t-meta min-w-0 truncate" title={concept.concept}>
                    {concept.concept}
                  </p>
                  <span className="shrink-0 text-fluid-2xs font-medium tabular-nums">
                    {formatPercent(concept.percentage)}
                  </span>
                </div>
                <Progress
                  value={concept.percentage}
                  className="mt-1.5 h-1"
                  indicatorClassName={concept.percentage < 50 ? 'bg-warning' : 'bg-primary'}
                  label={concept.concept}
                />
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="By difficulty" count={grade.difficulties.length} flush>
          <ul className="divide-y divide-border">
            {grade.difficulties.map((row) => (
              <li key={row.difficulty} className="list-row">
                <div className="flex items-center justify-between gap-2">
                  <p className="t-meta capitalize">{row.difficulty}</p>
                  <span className="text-fluid-2xs font-medium tabular-nums">
                    {formatPercent(row.percentage)}
                  </span>
                </div>
                <p className="t-meta text-muted-foreground">
                  {row.correct}/{row.total} correct
                </p>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="By format" count={grade.byQuestionKind.length} flush>
          <ul className="divide-y divide-border">
            {grade.byQuestionKind.map((row) => (
              <li key={row.questionKind} className="list-row">
                <div className="flex items-center justify-between gap-2">
                  <p className="t-meta">{QUESTION_KIND_LABELS[row.questionKind]}</p>
                  <span className="text-fluid-2xs font-medium tabular-nums">
                    {formatPercent(row.percentage)}
                  </span>
                </div>
                <p className="t-meta text-muted-foreground">
                  {row.correct}/{row.total} correct
                  {row.pending ? ` · ${row.pending} pending` : ''}
                </p>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <Panel title="Response review" description="Every question in this attempt." flush>
        <ul className="divide-y divide-border">
          {grade.responses.map((response, index) => {
            const written =
              response.questionKind === 'short_answer' || response.questionKind === 'long_answer';
            const pending = response.gradingStatus === 'pending_review';
            return (
              <li key={response.questionId} className="list-row">
                <div className="flex min-w-0 items-start justify-between gap-2">
                  <p className="t-body min-w-0 flex-1 font-medium">
                    <span className="mr-1.5 tabular-nums text-muted-foreground">
                      {index + 1}.
                    </span>
                    {response.prompt}
                  </p>
                  <span
                    className={cn(
                      'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-fluid-2xs font-medium',
                      pending
                        ? 'bg-warning-soft text-warning'
                        : response.isCorrect
                          ? 'bg-success-soft text-success'
                          : 'bg-destructive-soft text-destructive',
                    )}
                  >
                    {pending ? 'Pending' : response.isCorrect ? 'Correct' : 'Wrong'}
                  </span>
                </div>
                <p className="t-meta mt-1 whitespace-pre-wrap break-words rounded-xl border border-border/60 bg-surface-muted px-2 py-1.5">
                  <span className="font-semibold text-foreground">Your answer: </span>
                  {written
                    ? response.answerText?.trim() || 'No answer'
                    : response.selectedOption == null
                      ? 'No answer'
                      : `${String.fromCharCode(65 + response.selectedOption)}. ${
                          response.options[response.selectedOption] ?? ''
                        }`}
                </p>
                <p className="t-meta mt-1 whitespace-pre-wrap break-words text-muted-foreground">
                  <span className="font-semibold text-foreground">Expected: </span>
                  {written
                    ? response.expectedAnswer || 'No reference answer supplied.'
                    : `${String.fromCharCode(65 + response.correctOption)}. ${
                        response.options[response.correctOption] ?? ''
                      }`}
                </p>
              </li>
            );
          })}
        </ul>
      </Panel>
    </WorkspacePage>
  );
}
