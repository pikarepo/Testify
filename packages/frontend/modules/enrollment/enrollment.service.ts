import type { ClassEnrollmentCode, VerifiedClassAccess } from 'app-shared';
import { type HttpRequestOptions, http } from '../../lib';

export interface EnrollmentCodeCreateInput {
  classId: string;
  code?: string;
  label?: string;
  expiresAt?: string | null;
  maxUses?: number | null;
}

export interface EnrollmentCodeUpdateInput {
  label?: string;
  isActive?: boolean;
  expiresAt?: string | null;
  maxUses?: number | null;
}

export class EnrollmentService {
  /** Public: validates a student's code and returns its class, never the code. */
  verify(code: string): Promise<VerifiedClassAccess> {
    return http.post<VerifiedClassAccess>('/enrollment/verify', { code });
  }

  /** Signed-in student with no class: bind this code's class to the account. */
  joinClass(code: string): Promise<VerifiedClassAccess> {
    return http.post<VerifiedClassAccess>('/enrollment/join', { code });
  }

  listCodes(classId?: string, options?: HttpRequestOptions): Promise<ClassEnrollmentCode[]> {
    const query = classId ? `?classId=${encodeURIComponent(classId)}` : '';
    return http.get<ClassEnrollmentCode[]>(`/admin/enrollment-codes${query}`, options);
  }

  createCode(input: EnrollmentCodeCreateInput): Promise<ClassEnrollmentCode> {
    return http.post<ClassEnrollmentCode>('/admin/enrollment-codes', input);
  }

  updateCode(id: string, input: EnrollmentCodeUpdateInput): Promise<ClassEnrollmentCode> {
    return http.patch<ClassEnrollmentCode>(
      `/admin/enrollment-codes/${encodeURIComponent(id)}`,
      input,
    );
  }

  deleteCode(id: string): Promise<null> {
    return http.delete<null>(`/admin/enrollment-codes/${encodeURIComponent(id)}`);
  }
}

export const enrollmentService = new EnrollmentService();
