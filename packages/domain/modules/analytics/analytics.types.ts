import type { AttemptSummary } from '../attempt/attempt.types';
import type { ProfileSnapshot } from '../profile/profile.types';
import type { CategorySnapshot, Difficulty } from '../quiz/quiz.types';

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
}

export interface StudentReport {
  student: ProfileSnapshot;
  totals: StudentTotals;
  byCategory: GroupStat[];
  byConcept: ConceptStat[];
  byDifficulty: GroupStat[];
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
  hardestConcepts: ConceptStat[];
}

export interface CategoryLookup {
  categories: CategorySnapshot[];
}
