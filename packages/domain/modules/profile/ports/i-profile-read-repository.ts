import type { Id, PagedResult } from 'app-shared';
import type { BaseQueryVO } from '../../../value-objects/query.vo';
import type { ProfileReadModel } from '../read-models/profile.read-model';

export interface IProfileReadRepository {
  findById(id: Id): Promise<ProfileReadModel | null>;
  list(query: BaseQueryVO): Promise<PagedResult<ProfileReadModel>>;
}
