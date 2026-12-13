import type { Id } from 'app-shared';
import type { CategorySnapshot, QuestionFilter, QuestionSnapshot } from '../question-bank';

/** Read-only access to the versioned question bank. */
export interface IQuestionRepository {
  listCategories(): Promise<CategorySnapshot[]>;
  /** `QuestionFilter` now includes `questionKinds` and `difficultyMode`. */
  listQuestions(filter?: QuestionFilter): Promise<QuestionSnapshot[]>;
  findByIds(ids: Id[]): Promise<QuestionSnapshot[]>;
}
