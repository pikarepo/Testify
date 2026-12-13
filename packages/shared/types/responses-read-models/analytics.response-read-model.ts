import type {
  conceptType,
  dateTimeType,
  descriptionType,
  expectedAnswerType,
  Id,
  nameType,
  Slug,
} from '../../dtos';

import type {
  DifficultyLevel as Difficulty,
  GapLevel,
  GradingStatus,
  QuestionKind,
} from '../../literals';

import type { AttemptSummary } from './attempt.response-read-model';
import type { ProfileSnapshot } from './profile.response-read-model';

export interface ResponseFact {
  attemptId: Id;
  studentId: Id;
  questionId: Id;
  categoryId: Id;
  concept: conceptType;
  difficulty: Difficulty;
  isCorrect: boolean;
  timeSpentSeconds: number;
  submittedAt: dateTimeType;
  questionKind?: QuestionKind;
  subjectId?: Id | null;
  midtermId?: Id | null;
  gradingStatus?: GradingStatus;
  awardedMarks?: number;
  expectedAnswer?: expectedAnswerType | null;
}

export interface GroupStat {
  key: string;
  label: string;
  total: number;
  correct: number;
  percentage: number;
}

export interface ConceptStat extends GroupStat {
  categoryId: Id;
  categoryName: nameType;
  concept: conceptType;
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
  lastAttemptAt: dateTimeType | null;
}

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
  pendingReviewCount?: number;
}

export interface CategoryLookup {
  categories: Array<{
    id: Slug;
    name: nameType;
    description: descriptionType;
    weightPercent: number;
    sortOrder: number;
  }>;
}
