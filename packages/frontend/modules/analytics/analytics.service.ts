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
  AttemptListQueryDTO,
  ExportAttemptsQueryDTO,
  ExtendAttemptDTO,
  StudentListQueryDTO,
  VoidAttemptDTO,
  ReviewResponseDTO,
} from 'app-shared';
import { http, type PaginatedResponse } from '../../lib';

export interface AdminAttemptDetail {
  attempt: AttemptSummary;
  student: ProfileSnapshot | null;
  responses: GradedResponse[];
}

/** Filters shared by the student-facing and admin progress endpoints. */
export interface ProgressQuery {
  midtermId?: string;
  /** Either a list of ids or the CSV form accepted by the API. */
  subjectIds?: string[] | string;
}

/** Normalize the optional subject filter to the API's CSV representation. */
export function subjectIdsCsv(subjectIds: ProgressQuery['subjectIds']): string {
  if (Array.isArray(subjectIds)) return subjectIds.join(',');
  return subjectIds ?? '';
}

/** Instructor review decision for a written response awaiting grading. */
export type ReviewAttemptBody = ReviewResponseDTO & {
  /** Optional selector when an attempt has more than one pending response. */
  questionId?: string;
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
  getOverview(): Promise<ClassOverview> {
    return http.get<ClassOverview>('/analytics/overview');
  }

  listStudents(query: StudentListQueryDTO): Promise<PaginatedResponse<StudentListItem>> {
    const params = new URLSearchParams({
      page: String(query.page),
      limit: String(query.limit),
    });
    if (query.search?.trim()) params.set('search', query.search.trim());
    return http.get<PaginatedResponse<StudentListItem>>(
      `/analytics/students?${params.toString()}`,
    );
  }

  listAllAttempts(
    query: AttemptListQueryDTO,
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
    );
  }

  /** Authenticated CSV export as a blob; filters are forwarded as query params. */
  exportAttemptsCsv(query: Partial<ExportAttemptsQueryDTO> = {}): Promise<Blob> {
    const params = new URLSearchParams();
    if (query.studentId) params.set('studentId', query.studentId);
    if (query.status) params.set('status', query.status);
    if (query.includeVoided) params.set('includeVoided', 'true');
    const serialized = params.toString();
    return http.download(`/analytics/export.csv${serialized ? `?${serialized}` : ''}`, {
      headers: { Accept: 'text/csv' },
    });
  }

  getStudentReport(studentId: string): Promise<StudentReport> {
    return http.get<StudentReport>(
      `/analytics/students/${encodeURIComponent(studentId)}/report`,
    );
  }

  /** Signed-in report, optionally narrowed to one exam period. */
  getMyReport(midtermId?: string): Promise<StudentReport> {
    const query = midtermId ? `?midtermId=${encodeURIComponent(midtermId)}` : '';
    return http.get<StudentReport>(`/analytics/me/report${query}`);
  }

  /** Progress for the signed-in student, optionally scoped by midterm/subjects. */
  getMyProgress(query: ProgressQuery = {}): Promise<StudentProgress> {
    return http.get<StudentProgress>(`/analytics/me/progress${progressQueryString(query)}`);
  }

  /** Admin view of one student's progress with the same optional filters. */
  getStudentProgress(studentId: string, query: ProgressQuery = {}): Promise<StudentProgress> {
    return http.get<StudentProgress>(
      `/analytics/students/${encodeURIComponent(studentId)}/progress${progressQueryString(query)}`,
    );
  }

  listStudentAttempts(studentId: string): Promise<AttemptSummary[]> {
    return http.get<AttemptSummary[]>(
      `/analytics/students/${encodeURIComponent(studentId)}/attempts`,
    );
  }

  getAttemptDetail(attemptId: string): Promise<AdminAttemptDetail> {
    return http.get<AdminAttemptDetail>(
      `/analytics/attempts/${encodeURIComponent(attemptId)}`,
    );
  }

  extendAttempt(attemptId: string, dto: ExtendAttemptDTO): Promise<AttemptSummary> {
    return http.post<AttemptSummary>(
      `/analytics/attempts/${encodeURIComponent(attemptId)}/extend`,
      dto,
    );
  }

  voidAttempt(attemptId: string, dto: VoidAttemptDTO): Promise<AttemptSummary> {
    return http.post<AttemptSummary>(
      `/analytics/attempts/${encodeURIComponent(attemptId)}/void`,
      dto,
    );
  }

  reviewAttemptResponse(
    attemptId: string,
    body: ReviewAttemptBody,
  ): Promise<ReviewAttemptResult> {
    return http.post<ReviewAttemptResult>(
      `/analytics/attempts/${encodeURIComponent(attemptId)}/review`,
      body,
    );
  }
}

/** Re-exported so progress/review contracts are reachable from the SDK root. */
export type { StudentProgress } from 'app-domain';
export type { ReviewResponseDTO, StudentProgressQueryDTO } from 'app-shared';

export const analyticsService = new AnalyticsService();
