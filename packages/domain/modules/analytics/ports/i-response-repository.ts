import type { Id, ResponseFact } from 'app-shared';

export interface IResponseRepository {
  listByStudent(studentId: Id): Promise<ResponseFact[]>;
  listAll(): Promise<ResponseFact[]>;
  /** Optional scoped read for exports, which know their attempt ids already. */
  listByAttempts?(attemptIds: Id[]): Promise<ResponseFact[]>;
}
