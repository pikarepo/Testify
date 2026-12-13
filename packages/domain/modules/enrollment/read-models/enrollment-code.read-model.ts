import type { dateTimeType, enrollmentCodeType, Id, labelType } from 'app-shared';

export interface EnrollmentCodeReadModel {
  id: Id;
  classId: Id;
  code: enrollmentCodeType;
  label: labelType;
  isActive: boolean;
  expiresAt: dateTimeType | null;
  maxUses: number | null;
  useCount: number;
  remainingUses: number | null;
  createdBy: Id | null;
  createdAt: dateTimeType;
  lastUsedAt: dateTimeType | null;
}
