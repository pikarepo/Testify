import type {
  CategorySnapshot,
  QuestionFilter,
  QuestionSnapshot,
} from '../quiz.types';

/** Read-only access to the versioned question bank. */
export interface IQuestionRepository {
  listCategories(): Promise<CategorySnapshot[]>;
  /** `QuestionFilter` now includes `questionKinds` and `difficultyMode`. */
  listQuestions(filter?: QuestionFilter): Promise<QuestionSnapshot[]>;
  findByIds(ids: string[]): Promise<QuestionSnapshot[]>;
}
