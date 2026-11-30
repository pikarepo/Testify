import type { GradingStatus } from 'app-shared/catalog/literals';

import type { AttemptSummary } from '../attempt/attempt.types';
import type { ProfileSnapshot } from '../profile/profile.types';
import type { CategorySnapshot, Difficulty, QuestionKind } from '../quiz/quiz.types';

export type GapLevel = 'critical' | 'weak' | 'developing' | 'solid' | 'strong';

export interface ResponseFact {
  attemptId: string;
  studentId: string;
  questionId: string;
  categoryId: string;
  concept: string;
  difficulty: Difficulty;
  isCorrect: boolean;
  timeSpentSeconds: number;
  submittedAt: string;
  /** Grading taxonomy of the question; absent for legacy responses. */
  questionKind?: QuestionKind;
  /** Catalog subject, when it can be resolved from the topic or attempt. */
  subjectId?: string | null;
  /** Midterm scope recorded on the attempt, when available. */
  midtermId?: string | null;
  /** Subjective answers awaiting review do not count as wrong or correct. */
  gradingStatus?: GradingStatus;
  /** Marks awarded by a reviewer for pending-review responses. */
  awardedMarks?: number;
  /** Reference answer written by the reviewer/admin for written questions. */
  expectedAnswer?: string | null;
}

export interface GroupStat {
  key: string;
  label: string;
  total: number;
  correct: number;
  percentage: number;
}

export interface ConceptStat extends GroupStat {
  categoryId: string;
  categoryName: string;
  concept: string;
  gapLevel: GapLevel;
}

export interface StudentTotals {
  attempts: number;
  questions: number;
  correct: number;
  wrong: number;
  unanswered: number;
  accuracy: number;
  averageScore: number;
  bestScore: number;
  totalTimeSeconds: number;
  /** Subjective responses awaiting review; excluded from accuracy denominators. */
  pendingReviewCount?: number;
}

export interface StudentReport {
  student: ProfileSnapshot;
  totals: StudentTotals;
  byCategory: GroupStat[];
  byConcept: ConceptStat[];
  byDifficulty: GroupStat[];
  byQuestionKind: GroupStat[];
  weakestConcepts: ConceptStat[];
  strongestConcepts: ConceptStat[];
  recentAttempts: AttemptSummary[];
}

export interface StudentListItem {
  student: ProfileSnapshot;
  attemptCount: number;
  averageScore: number;
  bestScore: number;
  accuracy: number;
  lastAttemptAt: string | null;
}

/** Admin ledger row: the attempt plus whose attempt it is. */
export interface AdminAttemptListItem extends AttemptSummary {
  student: ProfileSnapshot | null;
}

export interface ClassOverview {
  studentCount: number;
  attemptCount: number;
  accuracy: number;
  averageScore: number;
  byCategory: GroupStat[];
  byDifficulty: GroupStat[];
  byQuestionKind: GroupStat[];
  hardestConcepts: ConceptStat[];
  /** Written answers awaiting manual review; absent on older deployments. */
  pendingReviewCount?: number;
}

export interface CategoryLookup {
  categories: CategorySnapshot[];
}
