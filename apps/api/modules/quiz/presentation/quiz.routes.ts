import { Hono } from 'hono';
import type { AppEnv } from '../../../core/http/app-env';
import { getSecuritySettings } from '../../../lib/security-settings';
import { adminMiddleware } from '../../../middleware/admin';
import { authMiddleware } from '../../../middleware/auth';
import { enrollmentMiddleware } from '../../../middleware/enrollment';
import { rateLimit } from '../../../middleware/rate-limit';
import type { QuizController } from './quiz.controller';

export function createQuizRoutes(controller: QuizController) {
  const routes = new Hono<AppEnv>();

  routes.get('/blueprint', authMiddleware, enrollmentMiddleware, controller.getBlueprint);
  routes.get(
    '/practice',
    authMiddleware,
    enrollmentMiddleware,
    rateLimit({
      name: 'quiz-practice',
      windowMs: () => getSecuritySettings().rateLimit.windowMs,
      max: () => Math.max(10, Math.floor(getSecuritySettings().rateLimit.max / 4)),
      key: (c) => c.get('profile').id,
    }),
    controller.getPractice,
  );
  routes.get('/admin/stats', authMiddleware, adminMiddleware, controller.getBankStats);

  return routes;
}
