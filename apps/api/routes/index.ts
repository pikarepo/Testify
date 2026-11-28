import { Hono } from 'hono';
import type { Application } from '../composition-root';
import { createAnalyticsRoutes } from '../modules/analytics/presentation/analytics.routes';
import { createAttemptRoutes } from '../modules/attempt/presentation/attempt.routes';
import { createAuthRoutes } from '../modules/auth/presentation/auth.routes';
import { createCatalogRoutes } from '../modules/catalog/presentation/catalog.routes';
import { createQuizRoutes } from '../modules/quiz/presentation/quiz.routes';
import { createSettingsRoutes } from '../modules/settings/presentation/settings.routes';

export function createRoutes({ modules }: Application) {
  const routes = new Hono();

  routes.route('/auth', createAuthRoutes(modules.auth.controller));
  routes.route('/catalog', createCatalogRoutes(modules.catalog.controller));
  routes.route('/quiz', createQuizRoutes(modules.quiz.controller));
  routes.route('/attempts', createAttemptRoutes(modules.attempt.controller));
  routes.route('/analytics', createAnalyticsRoutes(modules.analytics.controller));
  routes.route('/admin/settings', createSettingsRoutes(modules.settings.controller));

  return routes;
}
