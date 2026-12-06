import { Hono } from 'hono';
import type { AppEnv } from '../../../core/http/app-env';
import { getSecuritySettings } from '../../../lib/security-settings';
import { adminMiddleware } from '../../../middleware/admin';
import { authMiddleware } from '../../../middleware/auth';
import { clientIp, rateLimit } from '../../rate-limit/presentation/rate-limit.middleware';
import type { EnrollmentController } from './enrollment.controller';

/**
 * Public verification. The limiter is per IP and deliberately tighter than the
 * general bucket: this is the only endpoint that accepts a secret guess.
 */
export function createEnrollmentRoutes(controller: EnrollmentController) {
  const routes = new Hono<AppEnv>();

  const limiter = rateLimit({
    name: 'enrollment-verify',
    windowMs: () => Math.max(60_000, getSecuritySettings().rateLimit.windowMs),
    max: () => Math.max(5, Math.floor(getSecuritySettings().rateLimit.authMax / 3)),
    key: (c) => clientIp(c),
    message: 'Too many enrollment attempts. Wait a minute and try again.',
  });

  routes.post('/verify', limiter, controller.verify);
  // Signed-in students who have no class yet can bind one with the same code.
  routes.post(
    '/join',
    authMiddleware,
    rateLimit({
      name: 'enrollment-join',
      windowMs: () => Math.max(60_000, getSecuritySettings().rateLimit.windowMs),
      max: () => Math.max(5, Math.floor(getSecuritySettings().rateLimit.authMax / 3)),
      key: (c) => c.get('userId') ?? clientIp(c),
      message: 'Too many enrollment attempts. Wait a minute and try again.',
    }),
    controller.join,
  );

  return routes;
}

/** Code generation and lifecycle management stay admin-only. */
export function createEnrollmentAdminRoutes(controller: EnrollmentController) {
  const routes = new Hono<AppEnv>();

  routes.use('*', authMiddleware, adminMiddleware);
  routes.get('/', controller.list);
  routes.post('/', controller.create);
  routes.patch('/:id', controller.update);
  routes.delete('/:id', controller.remove);

  return routes;
}
