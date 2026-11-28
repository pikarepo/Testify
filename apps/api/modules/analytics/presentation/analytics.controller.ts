import {
  AttemptIdParamSchema,
  AttemptListQuerySchema,
  ExportAttemptsQuerySchema,
  ExtendAttemptDTOSchema,
  StudentIdParamSchema,
  StudentListQuerySchema,
  VoidAttemptDTOSchema,
} from 'app-shared';
import type { Context } from 'hono';
import { BaseController } from '../../../core/controller/base.controller';
import type { AnalyticsAppService } from '../application/analytics.app.service';

export class AnalyticsController extends BaseController<AnalyticsAppService> {
  myReport = async (c: Context) => {
    this.noCache(c);
    return this.ok(c, await this.service.getStudentReport(c.get('profile').id));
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
}
