import type { Id } from 'app-shared';
import type { AttemptState } from '../attempt.aggregate';

export interface IQuizAttemptRepository {
  FindByIdOrThrow(id: Id): Promise<AttemptState>;
  FindActiveByStudentAndQuiz(studentId: Id, assignmentId: Id | null): Promise<AttemptState | null>;
  Save(state: AttemptState): Promise<void>;
}
