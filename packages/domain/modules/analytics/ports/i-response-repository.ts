import type { Id, ResponseFact } from 'app-shared';

export interface IResponseRepository {
  listByStudent(studentId: Id): Promise<ResponseFact[]>;
  listAll(): Promise<ResponseFact[]>;
}
