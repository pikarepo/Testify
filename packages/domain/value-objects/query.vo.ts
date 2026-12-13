import { validateMinMax } from 'app-shared';
import { Quantity } from './quantity.vo';

export type QueryDirection = 'next' | 'prev';

export const DEFAULT_PAGE_LIMIT = 20;
export const MAX_PAGE_LIMIT = 2000;

export interface BaseQueryProps {
  filter?: Record<string, unknown>;
  cursor?: string | null;
  limit?: Quantity | number;
  direction?: QueryDirection;
  sort?: Record<string, 1 | -1> | null;
}

export class BaseQueryVO {
  private constructor(
    private readonly _filter: Record<string, unknown>,
    private readonly _cursor: string | null,
    private readonly _limit: Quantity,
    private readonly _direction: QueryDirection,
    private readonly _sort: Record<string, 1 | -1> | null,
  ) {}

  get filter(): Record<string, unknown> {
    return this._filter;
  }

  get cursor(): string | null {
    return this._cursor;
  }

  get limit(): Quantity {
    return this._limit;
  }

  get direction(): QueryDirection {
    return this._direction;
  }

  get sort(): Record<string, 1 | -1> | null {
    return this._sort;
  }

  toPaginationParams(): {
    filter: Record<string, unknown>;
    cursor?: string;
    limit: number;
    direction: QueryDirection;
    sort?: Record<string, 1 | -1>;
  } {
    return {
      filter: this._filter,
      ...(this._cursor ? { cursor: this._cursor } : {}),
      limit: this._limit.value,
      direction: this._direction,
      ...(this._sort ? { sort: this._sort } : {}),
    };
  }

  static create(props: BaseQueryProps = {}): BaseQueryVO {
    let requested = DEFAULT_PAGE_LIMIT;
    if (props.limit instanceof Quantity) {
      requested = props.limit.value;
    } else if (props.limit !== undefined) {
      requested = props.limit;
    }
    const safe = validateMinMax(requested, requested) ? Math.trunc(requested) : DEFAULT_PAGE_LIMIT;
    const clamped = Math.max(1, Math.min(safe, MAX_PAGE_LIMIT));

    return new BaseQueryVO(
      props.filter ?? {},
      props.cursor ?? null,
      Quantity.create(clamped),
      props.direction ?? 'next',
      props.sort ?? null,
    );
  }

  static rehydrate(
    filter: Record<string, unknown>,
    cursor: string | null,
    limit: Quantity,
    direction: QueryDirection,
    sort: Record<string, 1 | -1> | null = null,
  ): BaseQueryVO {
    return new BaseQueryVO(filter, cursor, limit, direction, sort);
  }
}
