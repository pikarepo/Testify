import type { Id } from 'app-shared';
import type { ProgressInputs } from '../progress.aggregate';

/** Read-only access to the facts a student progress report needs. */
export interface IProgressRepository {
  loadInputs(studentId: Id): Promise<ProgressInputs>;
}
