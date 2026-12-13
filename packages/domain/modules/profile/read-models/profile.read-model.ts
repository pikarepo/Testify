import type { dateTimeType, emailType, Id, nameType, Role } from 'app-shared';

export interface ProfileReadModel {
  id: Id;
  email: emailType;
  fullName: nameType;
  role: Role;
  classId: Id | null;
  semesterId: Id | null;
  isBlocked: boolean;
  blockedBy: Id | null;
  isBanned: boolean;
  bannedUntil: dateTimeType | null;
  isDeleted: boolean;
  deletedBy: Id | null;
  lastLogin: dateTimeType | null;
  createdAt: dateTimeType;
}
