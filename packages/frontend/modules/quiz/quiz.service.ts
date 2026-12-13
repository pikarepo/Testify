import type { QuestionSnapshot } from 'app-domain';
import type {
  DifficultyLevelValue,
  DifficultyModeValue,
  descriptionType,
  Id,
  labelType,
  nameType,
  QuestionKindValue,
  QuestionTypeValue,
  Slug,
  titleType,
} from 'app-shared';
import { type HttpRequestOptions, http } from '../../lib';
export interface QuizSubjectOption {
  id: Id;
  slug: Slug;
  name: nameType;
}

export interface QuizChapterOption {
  id: Id;
  subjectId?: Id;
  title: titleType;
  weightPercent: number;
  questionCount: number;
}

export interface QuizBlueprintFilters {
  questionKinds: Array<{ kind: QuestionKindValue; label: labelType; count: number }>;
  questionTypes?: Array<{ type: QuestionTypeValue; label?: labelType; count?: number }>;
  difficulties: Array<{ level: DifficultyLevelValue; count: number }>;
  difficultyModes: DifficultyModeValue[];
}

export interface QuizBlueprint {
  subject: nameType;
  subjectId?: Id;
  totalQuestions: number;
  categories: Array<{
    id: Id;
    name: nameType;
    description: descriptionType;
    weightPercent: number;
    sortOrder: number;
    questionCount: number;
  }>;
  chapters: QuizChapterOption[];
  subjects: QuizSubjectOption[];
  policy?: {
    durationMinutes: number;
    secondsPerQuestion?: number;
    maxAttempts: number;
    passPercentage: number;
    lateGraceSeconds: number;
  };
  filters?: QuizBlueprintFilters;
}

export interface PracticeQuestion extends QuestionSnapshot {
  categoryName: nameType;
}

export interface PracticeResult {
  count: number;
  questions: PracticeQuestion[];
  /** Admin seconds-per-question so guest attempts share the server's timer. */
  secondsPerQuestion?: number;
}

export interface BankStats {
  total: number;
  byCategory: Array<{ categoryId: Id; count: number }>;
  byDifficulty: Array<{ difficulty: DifficultyLevelValue; count: number }>;
  byType: Array<{ type: QuestionTypeValue; count: number }>;
  byQuestionKind: Array<{ questionKind: QuestionKindValue; count: number }>;
}

export interface PracticeInput {
  count: number;
  categoryIds?: Id[];
  subjectId?: Id;
  chapterId?: Id;
  topicIds?: Id[];
  midtermId?: Id;
  /** Answer formats to draw from, e.g. `['mcq', 'short_answer']` (CSV on the wire). */
  questionKinds?: QuestionKindValue[];
  /** Question styles; empty/absent means all styles. Canonical request field: `types`. */
  types?: QuestionTypeValue[];
  /** Difficulty mix: `mixed`, `easy`, `moderate` or `difficult`. */
  difficultyMode?: DifficultyModeValue;
}

export interface QuizBlueprintScope {
  subjectId?: Id;
  chapterId?: Id;
  topicIds?: Id[];
  midtermId?: Id;
  questionKinds?: QuestionKindValue[];
  types?: QuestionTypeValue[];
  difficultyMode?: DifficultyModeValue;
}

/** Shared CSV serializer: only non-empty filters reach the wire. */
function csv(values: readonly string[] | undefined): string | undefined {
  return values?.length ? values.join(',') : undefined;
}

export class QuizService {
  getBlueprint(
    scope: QuizBlueprintScope = {},
    options?: HttpRequestOptions,
  ): Promise<QuizBlueprint> {
    const params = new URLSearchParams();
    if (scope.subjectId) params.set('subjectId', scope.subjectId);
    if (scope.chapterId) params.set('chapterId', scope.chapterId);
    const topicIds = csv(scope.topicIds);
    if (topicIds) params.set('topicIds', topicIds);
    if (scope.midtermId) params.set('midtermId', scope.midtermId);
    const questionKinds = csv(scope.questionKinds);
    if (questionKinds) params.set('questionKinds', questionKinds);
    // Older APIs ignore the unknown param; newer ones can filter by style.
    const types = csv(scope.types);
    if (types) params.set('types', types);
    if (scope.difficultyMode) params.set('difficultyMode', scope.difficultyMode);
    const suffix = params.toString();
    return http.get<QuizBlueprint>(`/quiz/blueprint${suffix ? `?${suffix}` : ''}`, options);
  }

  getPractice(input: PracticeInput, options?: HttpRequestOptions): Promise<PracticeResult> {
    const params = new URLSearchParams({ count: String(input.count) });
    const categories = csv(input.categoryIds);
    if (categories) params.set('categories', categories);
    const topicIds = csv(input.topicIds);
    if (topicIds) params.set('topicIds', topicIds);
    if (input.subjectId) params.set('subjectId', input.subjectId);
    if (input.chapterId) params.set('chapterId', input.chapterId);
    if (input.midtermId) params.set('midtermId', input.midtermId);
    const questionKinds = csv(input.questionKinds);
    if (questionKinds) params.set('questionKinds', questionKinds);
    const types = csv(input.types);
    if (types) params.set('types', types);
    if (input.difficultyMode) params.set('difficultyMode', input.difficultyMode);
    return http.get<PracticeResult>(`/quiz/practice?${params.toString()}`, options);
  }

  getBankStats(subjectId?: Id, options?: HttpRequestOptions): Promise<BankStats> {
    const params = new URLSearchParams();
    if (subjectId) params.set('subjectId', subjectId);
    const suffix = params.toString();
    return http.get<BankStats>(`/quiz/admin/stats${suffix ? `?${suffix}` : ''}`, options);
  }
}

/** Re-exported so callers can type kind/mode filters without importing app-shared directly. */
export type {
  DifficultyLevelValue,
  DifficultyModeValue,
  QuestionKindValue,
  QuestionTypeValue,
} from 'app-shared';

export const quizService = new QuizService();
