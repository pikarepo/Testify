import type {
  Id,
  PaperAnnotations,
  PaperSubmission,
  PaperSubmissionPage,
  passwordType,
} from 'app-shared';
import { type HttpRequestOptions, http } from '../../lib';
export class SubmissionService {
  mine(assignmentId: Id, options?: HttpRequestOptions): Promise<PaperSubmission | null> {
    return http.get<PaperSubmission | null>(
      `/submissions/assignments/${encodeURIComponent(assignmentId)}/mine`,
      options,
    );
  }

  uploadPage(assignmentId: Id, file: File, password?: passwordType): Promise<PaperSubmissionPage> {
    const form = new FormData();
    form.set('file', file);
    if (password) form.set('password', password);
    return http.upload<PaperSubmissionPage>(
      `/submissions/assignments/${encodeURIComponent(assignmentId)}/pages`,
      form,
    );
  }

  deletePage(assignmentId: Id, pageId: Id): Promise<null> {
    return http.delete<null>(
      `/submissions/assignments/${encodeURIComponent(assignmentId)}/pages/${encodeURIComponent(pageId)}`,
    );
  }

  uploadFile(assignmentId: Id, file: File, password?: passwordType): Promise<PaperSubmission> {
    const form = new FormData();
    form.set('file', file);
    if (password) form.set('password', password);
    return http.upload<PaperSubmission>(
      `/submissions/assignments/${encodeURIComponent(assignmentId)}/file`,
      form,
    );
  }

  deleteFile(assignmentId: Id, password?: passwordType): Promise<PaperSubmission | null> {
    const suffix = password ? `?password=${encodeURIComponent(password)}` : '';
    return http.delete<PaperSubmission | null>(
      `/submissions/assignments/${encodeURIComponent(assignmentId)}/file${suffix}`,
    );
  }

  submitPaper(assignmentId: Id, password?: passwordType): Promise<PaperSubmission> {
    return http.post<PaperSubmission>(
      `/submissions/assignments/${encodeURIComponent(assignmentId)}/submit-paper`,
      { password },
    );
  }

  submit(assignmentId: Id, password?: passwordType): Promise<PaperSubmission> {
    return http.post<PaperSubmission>(
      `/submissions/assignments/${encodeURIComponent(assignmentId)}/submit`,
      { password },
    );
  }

  listForAssignment(assignmentId: Id, options?: HttpRequestOptions): Promise<PaperSubmission[]> {
    return http.get<PaperSubmission[]>(
      `/submissions/assignments/${encodeURIComponent(assignmentId)}`,
      options,
    );
  }

  getForAdmin(submissionId: Id, options?: HttpRequestOptions): Promise<PaperSubmission> {
    return http.get<PaperSubmission>(`/submissions/${encodeURIComponent(submissionId)}`, options);
  }

  saveAnnotations(pageId: Id, annotations: PaperAnnotations): Promise<PaperSubmissionPage> {
    return http.patch<PaperSubmissionPage>(
      `/submissions/pages/${encodeURIComponent(pageId)}/annotations`,
      annotations,
    );
  }
}

export const submissionService = new SubmissionService();
