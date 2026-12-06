import { Hono } from 'hono';
import type { AppEnv } from '../../../core/http/app-env';
import { getSecuritySettings } from '../../../lib/security-settings';
import { authMiddleware } from '../../../middleware/auth';
import { enrollmentMiddleware } from '../../../middleware/enrollment';
import { rateLimit } from '../../rate-limit/presentation/rate-limit.middleware';
import type { AttemptController } from './attempt.controller';

export function createAttemptRoutes(controller: AttemptController) {
  const routes = new Hono<AppEnv>();

  routes.post('/', authMiddleware, enrollmentMiddleware, controller.start);
  routes.get('/active', authMiddleware, enrollmentMiddleware, controller.active);
  routes.get('/my', authMiddleware, enrollmentMiddleware, controller.listMine);
  routes.get('/:id', authMiddleware, enrollmentMiddleware, controller.getMine);
  routes.put('/:id/progress', authMiddleware, enrollmentMiddleware, controller.saveProgress);
  routes.post('/:id/abandon', authMiddleware, enrollmentMiddleware, controller.abandon);
  routes.post(
    '/:id/submit',
    authMiddleware,
    enrollmentMiddleware,
    rateLimit({
      name: 'attempt-submit',
      windowMs: () => getSecuritySettings().rateLimit.windowMs,
      max: () => getSecuritySettings().rateLimit.submitMax,
      key: (c) => c.get('profile').id,
    }),
    controller.submit,
  );

  return routes;
}
