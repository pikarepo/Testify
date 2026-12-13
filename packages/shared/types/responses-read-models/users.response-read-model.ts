import type { dateTimeType, Id } from '../../dtos';

export interface BlockedUsers {
  userIds: Id[];
  updatedAt?: dateTimeType;
}
