import type { Id } from 'app-shared';
import type { QuizAssignmentState } from '../quiz-assignment.aggregate';

/** Store of quiz and file assignments. */
export interface IQuizAssignmentRepository {
  FindByIdOrThrow(id: Id): Promise<QuizAssignmentState>;
  ListByClass(classId: Id): Promise<QuizAssignmentState[]>;
  Save(state: QuizAssignmentState): Promise<void>;
}
