import type { dateTimeType, emailType, Id, nameType } from '../../dtos';

import type { Role } from '../../literals';

export interface ProfileSnapshot {
  id: Id;
  email: emailType;
  fullName: nameType;
  role: Role;
  createdAt: dateTimeType;

  classId?: Id | null;
  semesterId?: Id | null;
}
