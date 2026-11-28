import { Hono } from 'hono';
import type { AppEnv } from '../../../core/http/app-env';
import { getSecuritySettings } from '../../../lib/security-settings';
import { authMiddleware } from '../../../middleware/auth';
import { rateLimit } from '../../../middleware/rate-limit';
import type { AttemptController } from './attempt.controller';

export function createAttemptRoutes(controller: AttemptController) {
  const routes = new Hono<AppEnv>();

  routes.post('/', authMiddleware, controller.start);
  routes.get('/active', authMiddleware, controller.active);
  routes.get('/my', authMiddleware, controller.listMine);
  routes.get('/:id', authMiddleware, controller.getMine);
  routes.put('/:id/progress', authMiddleware, controller.saveProgress);
  routes.post('/:id/abandon', authMiddleware, controller.abandon);
  routes.post(
    '/:id/submit',
    authMiddleware,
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
