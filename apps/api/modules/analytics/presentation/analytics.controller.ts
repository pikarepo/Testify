import {
  AttemptIdParamSchema,
  AttemptListQuerySchema,
  ExportAttemptsQuerySchema,
  ExtendAttemptDTOSchema,
  ReviewResponseDTOSchema,
  StudentIdParamSchema,
  StudentListQuerySchema,
  StudentProgressQuerySchema,
  StudentReportQuerySchema,
  VoidAttemptDTOSchema,
} from 'app-shared';
import type { Context } from 'hono';
import { z } from 'zod';
import { BaseController } from '../../../core/controller/base.controller';
import type { AnalyticsAppService } from '../application/analytics.app.service';

/**
 * The review body is the shared decision DTO; `questionId` is accepted from the
 * query string (or body for newer clients) to select the pending response.
 */
const AttemptReviewRequestSchema = ReviewResponseDTOSchema.extend({
  questionId: z.string().min(1).optional(),
});

export class AnalyticsController extends BaseController<AnalyticsAppService> {
  myReport = async (c: Context) => {
    const query = this.query(c, StudentReportQuerySchema);
    this.noCache(c);
    return this.ok(
      c,
      await this.service.getMyReport(c.get('profile').id, c.get('profile'), query.midtermId),
    );
  };

  myProgress = async (c: Context) => {
    const query = this.query(c, StudentProgressQuerySchema);
    const profile = c.get('profile');
    this.noCache(c);
    return this.ok(c, await this.service.getMyProgress(profile.id, profile, query));
  };

  overview = async (c: Context) => {
    this.noCache(c);
    return this.ok(c, await this.service.getOverview());
  };

  listStudents = async (c: Context) => {
    const query = this.query(c, StudentListQuerySchema);
    const result = await this.service.listStudents(query);
    this.noCache(c);
    return this.paginated(
      c,
      result.items,
      this.paginationOf(result.page, result.limit, result.total),
    );
  };

  listAllAttempts = async (c: Context) => {
    const query = this.query(c, AttemptListQuerySchema);
    const result = await this.service.listAllAttempts(query);
    this.noCache(c);
    return this.paginated(
      c,
      result.items,
      this.paginationOf(result.page, result.limit, result.total),
    );
  };

  exportAttempts = async (c: Context) => {
    const query = this.query(c, ExportAttemptsQuerySchema);
    const csv = await this.service.exportAttemptsCsv(query);
    const date = new Date().toISOString().slice(0, 10);
    c.header('Content-Type', 'text/csv; charset=utf-8');
    c.header(
      'Content-Disposition',
      `attachment; filename="physics-attempts-${date}.csv"`,
    );
    c.header('Cache-Control', 'no-store');
    return c.body(csv, 200);
  };

  studentReport = async (c: Context) => {
    const studentId = this.param(c, 'studentId', StudentIdParamSchema);
    this.noCache(c);
    return this.ok(c, await this.service.getStudentReport(studentId));
  };

  studentProgress = async (c: Context) => {
    const studentId = this.param(c, 'studentId', StudentIdParamSchema);
    const query = this.query(c, StudentProgressQuerySchema);
    this.noCache(c);
    return this.ok(
      c,
      await this.service.getStudentProgress(studentId, query, c.get('profile')),
    );
  };

  attemptDetail = async (c: Context) => {
    const attemptId = this.param(c, 'attemptId', AttemptIdParamSchema);
    this.noCache(c);
    return this.ok(c, await this.service.getAttemptDetail(attemptId));
  };

  studentAttempts = async (c: Context) => {
    const studentId = this.param(c, 'studentId', StudentIdParamSchema);
    this.noCache(c);
    return this.ok(c, await this.service.listStudentAttempts(studentId));
  };

  extendAttempt = async (c: Context) => {
    const attemptId = this.param(c, 'attemptId', AttemptIdParamSchema);
    const dto = await this.body(c, ExtendAttemptDTOSchema);
    return this.ok(c, await this.service.extendAttempt(attemptId, dto));
  };

  voidAttempt = async (c: Context) => {
    const attemptId = this.param(c, 'attemptId', AttemptIdParamSchema);
    const dto = await this.body(c, VoidAttemptDTOSchema);
    return this.ok(c, await this.service.voidAttempt(attemptId, dto));
  };

  reviewAttemptResponse = async (c: Context) => {
    const attemptId = this.param(c, 'attemptId', AttemptIdParamSchema);
    const body = await this.body(c, AttemptReviewRequestSchema);
    const questionId = body.questionId ?? c.req.query('questionId');
    this.noCache(c);
    return this.ok(c, await this.service.reviewAttemptResponse(attemptId, questionId, body));
  };
}
