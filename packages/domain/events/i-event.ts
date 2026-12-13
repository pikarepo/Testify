export interface IEvent<TPayload = unknown> {
  readonly type: string;
  readonly occurredOn: Date;
  readonly payload: TPayload;
}
