import type { QuestionSnapshot } from 'app-domain';
import { http } from '../../lib';

export interface QuizSubjectOption {
  id: string;
  slug: string;
  name: string;
}

export interface QuizChapterOption {
  id: string;
  title: string;
  weightPercent: number;
  questionCount: number;
}

export interface QuizBlueprint {
  subject: string;
  subjectId?: string;
  totalQuestions: number;
  categories: Array<{
    id: string;
    name: string;
    description: string;
    weightPercent: number;
    sortOrder: number;
    questionCount: number;
  }>;
  chapters: QuizChapterOption[];
  subjects: QuizSubjectOption[];
  policy?: {
    durationMinutes: number;
    maxAttempts: number;
    passPercentage: number;
    lateGraceSeconds: number;
  };
}

export interface PracticeQuestion extends QuestionSnapshot {
  categoryName: string;
}

export interface PracticeResult {
  count: number;
  questions: PracticeQuestion[];
}

export interface BankStats {
  total: number;
  byCategory: Array<{ categoryId: string; count: number }>;
  byDifficulty: Array<{ difficulty: string; count: number }>;
  byType: Array<{ type: string; count: number }>;
}

export interface PracticeInput {
  count: number;
  categoryIds?: string[];
  subjectId?: string;
  chapterId?: string;
  topicIds?: string[];
  midtermId?: string;
}

export class QuizService {
  getBlueprint(scope: { subjectId?: string; chapterId?: string; midtermId?: string } = {}): Promise<QuizBlueprint> {
    const params = new URLSearchParams();
    if (scope.subjectId) params.set('subjectId', scope.subjectId);
    if (scope.chapterId) params.set('chapterId', scope.chapterId);
    if (scope.midtermId) params.set('midtermId', scope.midtermId);
    const suffix = params.toString();
    return http.get<QuizBlueprint>(`/quiz/blueprint${suffix ? `?${suffix}` : ''}`, { auth: false });
  }

  getPractice(input: PracticeInput): Promise<PracticeResult> {
    const params = new URLSearchParams({ count: String(input.count) });
    if (input.categoryIds?.length) params.set('categories', input.categoryIds.join(','));
    if (input.topicIds?.length) params.set('topicIds', input.topicIds.join(','));
    if (input.subjectId) params.set('subjectId', input.subjectId);
    if (input.chapterId) params.set('chapterId', input.chapterId);
    if (input.midtermId) params.set('midtermId', input.midtermId);
    return http.get<PracticeResult>(`/quiz/practice?${params.toString()}`, { auth: false });
  }

  getBankStats(subjectId?: string): Promise<BankStats> {
    return http.get<BankStats>(`/quiz/admin/stats${subjectId ? `?subjectId=${subjectId}` : ''}`);
  }
}

export const quizService = new QuizService();
