import type { Id } from '../dtos';

export interface Command {
  readonly type: string;

  readonly actorId: Id;
}

export interface Query {
  readonly type: string;
  readonly actorId: Id;
}

export interface ICommandHandler<TCommand extends Command, TResult> {
  execute(command: TCommand): Promise<TResult>;
}

export interface IQueryHandler<TQuery extends Query, TResult> {
  execute(query: TQuery): Promise<TResult>;
}

export interface CommandResult {
  id: Id;
}

export interface PagedResult<T> {
  items: T[];
  nextCursor: string | null;
}
