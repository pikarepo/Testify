import type {
  AdminAttemptListItem,
  AttemptSummary,
  ClassOverview,
  GradedResponse,
  ProfileSnapshot,
  StudentListItem,
  StudentProgress,
  StudentReport,
} from 'app-domain';
import type {
  attemptListQueryType,
  exportAttemptsQueryType,
  extendAttemptType,
  Id,
  reviewResponseType,
  studentListQueryType,
  voidAttemptType,
} from 'app-shared';
import { type HttpRequestOptions, http, type PaginatedResponse } from '../../lib';

export interface AdminAttemptDetail {
  attempt: AttemptSummary;
  student: ProfileSnapshot | null;
  responses: GradedResponse[];
}

/** Filters shared by the student-facing and admin progress endpoints. */
export interface ProgressQuery {
  midtermId?: Id;
  /** Either a list of ids or the CSV form accepted by the API. */
  subjectIds?: Id[] | string;
}

/** Normalize the optional subject filter to the API's CSV representation. */
export function subjectIdsCsv(subjectIds: ProgressQuery['subjectIds']): string {
  if (Array.isArray(subjectIds)) return subjectIds.join(',');
  return subjectIds ?? '';
}

/** Instructor review decision for a written response awaiting grading. */
export type ReviewAttemptBody = reviewResponseType & {
  /** Optional selector when an attempt has more than one pending response. */
  questionId?: Id;
};

export interface ReviewAttemptResult {
  attempt: AttemptSummary;
  response: GradedResponse;
}

function progressQueryString(query: ProgressQuery = {}): string {
  const params = new URLSearchParams();
  if (query.midtermId) params.set('midtermId', query.midtermId);
  const subjectIds = subjectIdsCsv(query.subjectIds);
  if (subjectIds) params.set('subjectIds', subjectIds);
  const serialized = params.toString();
  return serialized ? `?${serialized}` : '';
}

export class AnalyticsService {
  getOverview(options?: HttpRequestOptions): Promise<ClassOverview> {
    return http.get<ClassOverview>('/analytics/overview', options);
  }

  listStudents(
    query: studentListQueryType,
    options?: HttpRequestOptions,
  ): Promise<PaginatedResponse<StudentListItem>> {
    const params = new URLSearchParams({
      page: String(query.page),
      limit: String(query.limit),
    });
    if (query.search?.trim()) params.set('search', query.search.trim());
    return http.get<PaginatedResponse<StudentListItem>>(
      `/analytics/students?${params.toString()}`,
      options,
    );
  }

  listAllAttempts(
    query: attemptListQueryType,
    options?: HttpRequestOptions,
  ): Promise<PaginatedResponse<AdminAttemptListItem>> {
    const params = new URLSearchParams({
      page: String(query.page),
      limit: String(query.limit),
    });
    if (query.studentId) params.set('studentId', query.studentId);
    if (query.status) params.set('status', query.status);
    if (query.includeVoided) params.set('includeVoided', 'true');
    return http.get<PaginatedResponse<AdminAttemptListItem>>(
      `/analytics/attempts?${params.toString()}`,
      options,
    );
  }

  /** Authenticated CSV export as a blob; filters are forwarded as query params. */
  exportAttemptsCsv(query: Partial<exportAttemptsQueryType> = {}): Promise<Blob> {
    const params = new URLSearchParams();
    if (query.studentId) params.set('studentId', query.studentId);
    if (query.status) params.set('status', query.status);
    if (query.includeVoided) params.set('includeVoided', 'true');
    const serialized = params.toString();
    return http.download(`/analytics/export.csv${serialized ? `?${serialized}` : ''}`, {
      headers: { Accept: 'text/csv' },
    });
  }

  getStudentReport(studentId: Id, options?: HttpRequestOptions): Promise<StudentReport> {
    return http.get<StudentReport>(
      `/analytics/students/${encodeURIComponent(studentId)}/report`,
      options,
    );
  }

  /** Signed-in report, optionally narrowed to one exam period. */
  getMyReport(midtermId?: Id, options?: HttpRequestOptions): Promise<StudentReport> {
    const query = midtermId ? `?midtermId=${encodeURIComponent(midtermId)}` : '';
    return http.get<StudentReport>(`/analytics/me/report${query}`, options);
  }

  /** Progress for the signed-in student, optionally scoped by midterm/subjects. */
  getMyProgress(query: ProgressQuery = {}, options?: HttpRequestOptions): Promise<StudentProgress> {
    return http.get<StudentProgress>(
      `/analytics/me/progress${progressQueryString(query)}`,
      options,
    );
  }

  /** Admin view of one student's progress with the same optional filters. */
  getStudentProgress(
    studentId: Id,
    query: ProgressQuery = {},
    options?: HttpRequestOptions,
  ): Promise<StudentProgress> {
    return http.get<StudentProgress>(
      `/analytics/students/${encodeURIComponent(studentId)}/progress${progressQueryString(query)}`,
      options,
    );
  }

  listStudentAttempts(studentId: Id, options?: HttpRequestOptions): Promise<AttemptSummary[]> {
    return http.get<AttemptSummary[]>(
      `/analytics/students/${encodeURIComponent(studentId)}/attempts`,
      options,
    );
  }

  getAttemptDetail(attemptId: Id, options?: HttpRequestOptions): Promise<AdminAttemptDetail> {
    return http.get<AdminAttemptDetail>(
      `/analytics/attempts/${encodeURIComponent(attemptId)}`,
      options,
    );
  }

  extendAttempt(attemptId: Id, dto: extendAttemptType): Promise<AttemptSummary> {
    return http.post<AttemptSummary>(
      `/analytics/attempts/${encodeURIComponent(attemptId)}/extend`,
      dto,
    );
  }

  voidAttempt(attemptId: Id, dto: voidAttemptType): Promise<AttemptSummary> {
    return http.post<AttemptSummary>(
      `/analytics/attempts/${encodeURIComponent(attemptId)}/void`,
      dto,
    );
  }

  /** Admin delete: permanently removes the attempt and its answers. */
  deleteAttempt(attemptId: Id): Promise<null> {
    return http.delete<null>(`/analytics/attempts/${encodeURIComponent(attemptId)}`);
  }

  reviewAttemptResponse(attemptId: Id, body: ReviewAttemptBody): Promise<ReviewAttemptResult> {
    return http.post<ReviewAttemptResult>(
      `/analytics/attempts/${encodeURIComponent(attemptId)}/review`,
      body,
    );
  }
}

/** Re-exported so progress/review contracts are reachable from the SDK root. */
export type { StudentProgress } from 'app-domain';
export type { reviewResponseType, studentProgressQueryType } from 'app-shared';

export const analyticsService = new AnalyticsService();
