import type {
  ClassEnrollmentCode,
  codeInputType,
  enrollmentCodeCreateInput,
  enrollmentCodeUpdateInput,
  Id,
  VerifiedClassAccess,
} from 'app-shared';
import { type HttpRequestOptions, http } from '../../lib';

/** The shared input types, under the names the hooks already use. */
export type {
  enrollmentCodeCreateInput as EnrollmentCodeCreateInput,
  enrollmentCodeUpdateInput as EnrollmentCodeUpdateInput,
} from 'app-shared';

export class EnrollmentService {
  /** Public: validates a student's code and returns its class, never the code. */
  verify(code: codeInputType): Promise<VerifiedClassAccess> {
    return http.post<VerifiedClassAccess>('/enrollment/verify', { code });
  }

  /** Signed-in student with no class: bind this code's class to the account. */
  joinClass(code: codeInputType): Promise<VerifiedClassAccess> {
    return http.post<VerifiedClassAccess>('/enrollment/join', { code });
  }

  listCodes(classId?: Id, options?: HttpRequestOptions): Promise<ClassEnrollmentCode[]> {
    const query = classId ? `?classId=${encodeURIComponent(classId)}` : '';
    return http.get<ClassEnrollmentCode[]>(`/admin/enrollment-codes${query}`, options);
  }

  createCode(input: enrollmentCodeCreateInput): Promise<ClassEnrollmentCode> {
    return http.post<ClassEnrollmentCode>('/admin/enrollment-codes', input);
  }

  updateCode(id: Id, input: enrollmentCodeUpdateInput): Promise<ClassEnrollmentCode> {
    return http.patch<ClassEnrollmentCode>(
      `/admin/enrollment-codes/${encodeURIComponent(id)}`,
      input,
    );
  }

  deleteCode(id: Id): Promise<null> {
    return http.delete<null>(`/admin/enrollment-codes/${encodeURIComponent(id)}`);
  }
}

export const enrollmentService = new EnrollmentService();
