import type { dateTimeType, Id, reasonType } from '../../dtos';

import type { AttemptStatus } from '../../literals';

export interface AttemptSummary {
  id: Id;
  studentId: Id;
  status: AttemptStatus;
  questionCount: number;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  percentage: number;
  pendingReviewCount?: number;
  subjectId?: Id | null;
  midtermId?: Id | null;
  assignmentId?: Id | null;
  startedAt: dateTimeType;
  submittedAt: dateTimeType | null;
  durationSeconds: number;
  expiresAt?: dateTimeType | null;
  voidedAt?: dateTimeType | null;
  voidReason?: reasonType | null;
  extendedSeconds?: number;
}
