import type { ResponseFact } from '../analytics.types';

export interface IResponseRepository {
  listByStudent(studentId: string): Promise<ResponseFact[]>;
  listAll(): Promise<ResponseFact[]>;
}
