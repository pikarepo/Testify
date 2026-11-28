import { Hono } from 'hono';
import type { AppEnv } from '../../../core/http/app-env';
import { adminMiddleware } from '../../../middleware/admin';
import { authMiddleware } from '../../../middleware/auth';
import { enrollmentMiddleware } from '../../../middleware/enrollment';
import type { QuizController } from './quiz.controller';

export function createQuizRoutes(controller: QuizController) {
  const routes = new Hono<AppEnv>();

  routes.get('/blueprint', authMiddleware, enrollmentMiddleware, controller.getBlueprint);
  routes.get('/practice', authMiddleware, enrollmentMiddleware, controller.getPractice);
  routes.get('/admin/stats', authMiddleware, adminMiddleware, controller.getBankStats);

  return routes;
}
