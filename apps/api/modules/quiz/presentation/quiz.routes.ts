import { Hono } from 'hono';
import type { AppEnv } from '../../../core/http/app-env';
import { getSecuritySettings } from '../../../lib/security-settings';
import { adminMiddleware } from '../../../middleware/admin';
import { authMiddleware, optionalAuthMiddleware } from '../../../middleware/auth';
import { classAccessMiddleware } from '../../../middleware/class-access';
import { clientIp, rateLimit } from '../../rate-limit/presentation/rate-limit.middleware';
import type { QuizController } from './quiz.controller';

const accessKey = (c: Parameters<typeof clientIp>[0]) => c.get('userId') ?? clientIp(c);

export function createQuizRoutes(controller: QuizController) {
  const routes = new Hono<AppEnv>();

  routes.get('/blueprint', optionalAuthMiddleware, classAccessMiddleware, controller.getBlueprint);
  routes.get(
    '/practice',
    optionalAuthMiddleware,
    classAccessMiddleware,
    rateLimit({
      name: 'quiz-practice',
      windowMs: () => getSecuritySettings().rateLimit.windowMs,
      max: () => Math.max(10, Math.floor(getSecuritySettings().rateLimit.max / 4)),
      key: accessKey,
    }),
    controller.getPractice,
  );
  routes.get('/admin/stats', authMiddleware, adminMiddleware, controller.getBankStats);

  return routes;
}
