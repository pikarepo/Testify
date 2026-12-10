import { Hono } from 'hono';
import type { AppEnv } from '../../../core/http/app-env';
import { adminMiddleware } from '../../../middleware/admin';
import { authMiddleware } from '../../../middleware/auth';
import type { AuthController } from './auth.controller';

export function createAuthRoutes(controller: AuthController) {
  const routes = new Hono<AppEnv>();

  routes.get('/google', controller.google);
  routes.post('/mobile/exchange', controller.mobileExchange);
  routes.post('/logout', authMiddleware, controller.logout);
  routes.get('/me', authMiddleware, controller.me);
  routes.get('/users', authMiddleware, adminMiddleware, controller.listUsers);
  routes.patch('/users/:id', authMiddleware, adminMiddleware, controller.updateUser);
  routes.patch('/users/:id/role', authMiddleware, adminMiddleware, controller.setRole);
  routes.delete('/users/:id', authMiddleware, adminMiddleware, controller.deleteUser);
  routes.get('/users/blocked', authMiddleware, adminMiddleware, controller.listBlocked);
  routes.patch('/users/:id/block', authMiddleware, adminMiddleware, controller.setBlocked);

  return routes;
}
