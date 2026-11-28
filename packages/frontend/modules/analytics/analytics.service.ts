import type {
  AdminAttemptListItem,
  AttemptSummary,
  ClassOverview,
  GradedResponse,
  ProfileSnapshot,
  StudentListItem,
  StudentReport,
} from 'app-domain';
import type {
  AttemptListQueryDTO,
  ExtendAttemptDTO,
  StudentListQueryDTO,
  VoidAttemptDTO,
} from 'app-shared';
import { http, type PaginatedResponse } from '../../lib';

export interface AdminAttemptDetail {
  attempt: AttemptSummary;
  student: ProfileSnapshot | null;
  responses: GradedResponse[];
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

  getStudentReport(studentId: string): Promise<StudentReport> {
    return http.get<StudentReport>(
      `/analytics/students/${encodeURIComponent(studentId)}/report`,
    );
  }

  getMyReport(): Promise<StudentReport> {
    return http.get<StudentReport>('/analytics/me/report');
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
}

export const analyticsService = new AnalyticsService();
