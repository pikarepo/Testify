import { Hono } from 'hono';
import type { AppEnv } from '../../../core/http/app-env';
import { adminMiddleware } from '../../../middleware/admin';
import { authMiddleware } from '../../../middleware/auth';
import type { SettingsController } from './settings.controller';

export function createSettingsRoutes(controller: SettingsController) {
  const routes = new Hono<AppEnv>();

  routes.use('*', authMiddleware, adminMiddleware);
  routes.get('/', controller.get);
  routes.patch('/', controller.update);

  return routes;
}
