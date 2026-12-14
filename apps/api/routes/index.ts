import { resolve } from 'node:path';
import { Hono } from 'hono';
import type { Application } from '../composition-root';
import { env } from '../lib/env';
import { createAgentBridgeRoutes } from '../modules/agent-bridge/presentation/agent-bridge.routes';
import { createAnalyticsRoutes } from '../modules/analytics/presentation/analytics.routes';
import { createAppReleaseRoutes } from '../modules/app-release/app-release.routes';
import { AndroidReleaseStore } from '../modules/app-release/release-store';
import { createAttemptRoutes } from '../modules/attempt/presentation/attempt.routes';
import { createAuthRoutes } from '../modules/auth/presentation/auth.routes';
import { createCatalogRoutes } from '../modules/catalog/presentation/catalog.routes';
import {
  createEnrollmentAdminRoutes,
  createEnrollmentRoutes,
} from '../modules/enrollment/presentation/enrollment.routes';
import { createQuizRoutes } from '../modules/quiz/presentation/quiz.routes';
import { createSettingsRoutes } from '../modules/settings/presentation/settings.routes';
import { createSubmissionRoutes } from '../modules/submissions/presentation/submission.routes';

function defaultReleaseDir(): string {
  if (env.androidReleaseDir.trim()) return resolve(env.androidReleaseDir.trim());
  // apps/api/.local/android-release when ANDROID_RELEASE_DIR is unset, so a
  // local run works with no configuration. Production should set the env var
  // to durable storage that survives deploys.
  return new URL('../.local/android-release', import.meta.url).pathname;
}

export function createRoutes({ modules }: Application) {
  const routes = new Hono();

  const releaseStore = new AndroidReleaseStore({
    rootDir: defaultReleaseDir(),
    maxBytes: env.androidReleaseMaxBytes,
    minimumSupportedVersionCode: env.androidReleaseMinVersionCode,
  });
  // Best effort: drop uploads left by an interrupted publish. Never blocks boot.
  void releaseStore.cleanupStaleTemps().catch(() => undefined);

  routes.route('/auth', createAuthRoutes(modules.auth.controller));
  routes.route('/catalog', createCatalogRoutes(modules.catalog.controller));
  routes.route('/enrollment', createEnrollmentRoutes(modules.enrollment.controller));
  routes.route(
    '/admin/enrollment-codes',
    createEnrollmentAdminRoutes(modules.enrollment.controller),
  );
  routes.route('/quiz', createQuizRoutes(modules.quiz.controller));
  routes.route('/attempts', createAttemptRoutes(modules.attempt.controller));
  routes.route('/analytics', createAnalyticsRoutes(modules.analytics.controller));
  routes.route('/admin/settings', createSettingsRoutes(modules.settings.controller));
  routes.route('/agent-bridge', createAgentBridgeRoutes(modules.agentBridge.controller));
  routes.route('/submissions', createSubmissionRoutes(modules.submissions.controller));
  routes.route('/app/version', createAppReleaseRoutes(releaseStore));

  return routes;
}
