import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { secureHeaders } from 'hono/secure-headers';
import { serveStatic } from 'hono/bun';
import { createApplication } from './composition-root';
import { registerErrorHandler } from './errors/error-handler';
import { env, isGoogleConfigured, isRedisConfigured, isSupabaseConfigured } from './lib/env';
import { waitForRedisReady } from './lib/redis';
import { getSecuritySettings } from './lib/security-settings';
import { rateLimit } from './middleware/rate-limit';
import { refreshBlocklistMiddleware } from './middleware/refresh-blocklist';
import { jsonBodyLimit, requestGuards } from './middleware/request-limits';
import { createRoutes } from './routes';

const application = await createApplication();

// Load the admin-managed security settings before serving requests so the
// domain allowlist and rate limits are enforced from the first request.
if (isSupabaseConfigured()) {
  const settingsTimer = setInterval(() => {
    try {
      application.modules.settings.appService?.refreshLax().catch(() => {});
      application.modules.auth.blocklist.refresh().catch(() => {});
    } catch {
      // Ignore periodic refresh failures.
    }
  }, 30_000);
  settingsTimer.unref();
}

await waitForRedisReady().catch(() => {});

// Keep serving even when Redis is unavailable; rate limiting falls back to
// memory counters per the middleware's fail-open behavior.
if (!application.modules.settings.appService) {
  console.warn('[settings] security settings module unavailable; defaulting to env-based settings.');
}


const app = new Hono();
const webRoot = new URL('../../web/', import.meta.url).pathname;

app.use(logger());
app.use('*', requestGuards());
app.use('/api/*', jsonBodyLimit());
app.use(
  '*',
  secureHeaders({
    contentSecurityPolicy: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:'],
      connectSrc: ["'self'"],
    },
    xFrameOptions: 'DENY',
    xContentTypeOptions: 'nosniff',
    referrerPolicy: 'no-referrer',
  }),
);
app.use(
  '*',
  cors({
    origin: (origin) => {
      if (!origin) return env.corsOrigins[0] ?? '*';
      if (env.corsOrigins.length === 0 || env.corsOrigins.includes(origin)) return origin;
      return env.corsOrigins[0] ?? '*';
    },
    credentials: true,
    allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
  }),
);
app.options('*', (c) => c.text(''));

app.get('/health', (c) =>
  c.json({
    success: true,
    data: {
      status: 'ok',
      supabaseConfigured: isSupabaseConfigured(),
      googleConfigured: isGoogleConfigured(),
      rateLimit: {
        enabled: getSecuritySettings().rateLimit.enabled,
        redisConfigured: isRedisConfigured(),
      },
    },
  }),
);

// Auth and API buckets are separate; the stricter auth bucket runs first.
// The enabled flag and values come from the admin settings cache so dashboard
// changes take effect without a restart.
app.use(
  '/api/auth/*',
  rateLimit({
    name: 'auth',
    windowMs: () => getSecuritySettings().rateLimit.windowMs,
    max: () => getSecuritySettings().rateLimit.authMax,
  }),
);
app.use(
  '/api/*',
  rateLimit({
    name: 'api',
    windowMs: () => getSecuritySettings().rateLimit.windowMs,
    max: () => getSecuritySettings().rateLimit.max,
  }),
);

// Refresh has no access token, so it needs its own blocklist guard before the
// controller can issue a new session. Other auth routes are guarded by
// authMiddleware, which already rejects blocked accounts.
app.use('/api/auth/refresh', refreshBlocklistMiddleware);

app.route('/api', createRoutes(application));



registerErrorHandler(app);

export default {
  port: env.port,
  fetch: app.fetch,
  reusePort: false,
  idleTimeout: 60,
};
