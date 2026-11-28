import { Hono } from 'hono';
import type { AppEnv } from '../../../core/http/app-env';
import { adminMiddleware } from '../../../middleware/admin';
import { authMiddleware } from '../../../middleware/auth';
import { enrollmentMiddleware } from '../../../middleware/enrollment';
import type { AnalyticsController } from './analytics.controller';

export function createAnalyticsRoutes(controller: AnalyticsController) {
  const routes = new Hono<AppEnv>();

  // Every analytics route needs a session; only the self report is student-safe.
  routes.use('*', authMiddleware);
  routes.get('/me/report', enrollmentMiddleware, controller.myReport);
  routes.get('/overview', adminMiddleware, controller.overview);
  routes.get('/export.csv', adminMiddleware, controller.exportAttempts);
  routes.get('/students', adminMiddleware, controller.listStudents);
  routes.get('/students/:studentId/attempts', adminMiddleware, controller.studentAttempts);
  routes.get('/students/:studentId/report', adminMiddleware, controller.studentReport);
  routes.get('/attempts', adminMiddleware, controller.listAllAttempts);
  routes.get('/attempts/:attemptId', adminMiddleware, controller.attemptDetail);
  routes.post('/attempts/:attemptId/extend', adminMiddleware, controller.extendAttempt);
  routes.post('/attempts/:attemptId/void', adminMiddleware, controller.voidAttempt);

  return routes;
}
