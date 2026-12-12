import type { PaperAnnotations, PaperSubmission, PaperSubmissionPage } from 'app-shared';
import { type HttpRequestOptions, http } from '../../lib';

export class SubmissionService {
  mine(assignmentId: string, options?: HttpRequestOptions): Promise<PaperSubmission | null> {
    return http.get<PaperSubmission | null>(
      `/submissions/assignments/${encodeURIComponent(assignmentId)}/mine`,
      options,
    );
  }

  uploadPage(
    assignmentId: string,
    file: File,
    password?: string,
  ): Promise<PaperSubmissionPage> {
    const form = new FormData();
    form.set('file', file);
    if (password) form.set('password', password);
    return http.upload<PaperSubmissionPage>(
      `/submissions/assignments/${encodeURIComponent(assignmentId)}/pages`,
      form,
    );
  }

  deletePage(assignmentId: string, pageId: string): Promise<null> {
    return http.delete<null>(
      `/submissions/assignments/${encodeURIComponent(assignmentId)}/pages/${encodeURIComponent(pageId)}`,
    );
  }

  submit(assignmentId: string, password?: string): Promise<PaperSubmission> {
    return http.post<PaperSubmission>(
      `/submissions/assignments/${encodeURIComponent(assignmentId)}/submit`,
      { password },
    );
  }

  listForAssignment(
    assignmentId: string,
    options?: HttpRequestOptions,
  ): Promise<PaperSubmission[]> {
    return http.get<PaperSubmission[]>(
      `/submissions/assignments/${encodeURIComponent(assignmentId)}`,
      options,
    );
  }

  getForAdmin(submissionId: string, options?: HttpRequestOptions): Promise<PaperSubmission> {
    return http.get<PaperSubmission>(
      `/submissions/${encodeURIComponent(submissionId)}`,
      options,
    );
  }

  saveAnnotations(pageId: string, annotations: PaperAnnotations): Promise<PaperSubmissionPage> {
    return http.patch<PaperSubmissionPage>(
      `/submissions/pages/${encodeURIComponent(pageId)}/annotations`,
      annotations,
    );
  }
}

export const submissionService = new SubmissionService();
