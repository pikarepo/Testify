import type { enrollmentCodeType, Id } from 'app-shared';
import type { EnrollmentCodeState } from '../enrollment-code.aggregate';

/** Store of class enrollment codes. */
export interface IEnrollmentCodeRepository {
  FindByIdOrThrow(id: Id): Promise<EnrollmentCodeState>;
  /** Stored uppercase code, or null when no row matches. */
  FindByCode(code: enrollmentCodeType): Promise<EnrollmentCodeState | null>;
  Save(state: EnrollmentCodeState): Promise<void>;
}
