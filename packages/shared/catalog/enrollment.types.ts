import type { ClassRoom, Semester } from './catalog.types';

/**
 * Admin view of a class enrollment code. The code itself is only returned to
 * administrators; public verification returns `VerifiedClassAccess` instead.
 */
export interface ClassEnrollmentCode {
  id: string;
  classId: string;
  className: string;
  semesterId: string;
  semesterName: string;
  code: string;
  label: string;
  isActive: boolean;
  expiresAt: string | null;
  maxUses: number | null;
  useCount: number;
  remainingUses: number | null;
  createdBy: string | null;
  createdAt: string;
  lastUsedAt: string | null;
}

/** Result of a successful code verification. Never contains the code. */
export interface VerifiedClassAccess {
  enrollmentCodeId: string;
  class: ClassRoom;
  semester: Semester | null;
  verifiedAt: string;
}
