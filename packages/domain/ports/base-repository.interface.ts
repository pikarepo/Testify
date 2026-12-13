import type { PagedResult } from 'app-shared';

export interface IWriteRepository<TState> {
  Save(state: TState): Promise<void>;
}

export interface IReadRepository<TReadModel, TQuery> {
  list(query: TQuery): Promise<PagedResult<TReadModel>>;
}
