import type { dateTimeType, Id, labelType, nameType } from '../../dtos';
import type { enrollmentCodeType } from '../../request-dtos/enrollment';
import type { ClassRoom, Semester } from './catalog.response-read-model';

export interface ClassEnrollmentCode {
  id: Id;
  classId: Id;
  className: nameType;
  semesterId: Id;
  semesterName: nameType;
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

export interface VerifiedClassAccess {
  enrollmentCodeId: Id;
  class: ClassRoom;
  semester: Semester | null;
  verifiedAt: dateTimeType;
}
