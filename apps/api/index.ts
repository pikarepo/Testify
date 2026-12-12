import { Hono } from 'hono';
import { serveStatic } from 'hono/bun';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { createApplication } from './composition-root';
import { registerErrorHandler } from './errors/error-handler';
import {
  env,
  isDatabaseConfigured,
  isGoogleConfigured,
  isRedisConfigured,
  resolveCorsOrigin,
} from './lib/env';
import { waitForRedisReady } from './lib/redis';
import { getSecuritySettings } from './lib/security-settings';
import { crawlerGuard } from './middleware/crawler-guard';
import { jsonBodyLimit, requestGuards } from './middleware/request-limits';
import { auth } from './modules/auth/infrastructure/better-auth.provider';
import { rateLimit } from './modules/rate-limit/presentation/rate-limit.middleware';
import { strictLoginRateLimit } from './modules/rate-limit/presentation/strict-login-rate-limit';
import { createRoutes } from './routes';

const application = await createApplication();

// Load the admin-managed security settings before serving requests so the
// domain allowlist and rate limits are enforced from the first request.
if (isDatabaseConfigured()) {
  const settingsTimer = setInterval(() => {
    try {
      application.modules.settings.appService?.refreshLax().catch(() => {});
      application.modules.auth.blocklist.refresh().catch(() => {});
      // Keep DB-backed agent limits fresh and expire jobs whose agent died, so
      // a stuck job never blocks the user's concurrency slot forever.
      application.modules.agentBridge.repository.policy.get().catch(() => {});
      application.modules.agentBridge.appService.sweep().catch(() => {});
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
  console.warn(
    '[settings] security settings module unavailable; defaulting to env-based settings.',
  );
}

const app = new Hono();
const webRoot = new URL('../../web/', import.meta.url).pathname;

// Path-only request log. Query strings carry signed-content tokens and OAuth
// codes, which must never be written to access logs.
app.use('*', async (c, next) => {
  const startedAt = performance.now();
  await next();
  console.log(
    `${c.req.method} ${new URL(c.req.url).pathname} ${c.res.status} ${Math.round(
      performance.now() - startedAt,
    )}ms`,
  );
});
app.use('*', requestGuards());
app.use('*', crawlerGuard());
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
    origin: (origin) => resolveCorsOrigin(origin),
    credentials: true,
    allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization', 'X-Class-Enrollment-Code'],
  }),
);
app.options('*', (c) => c.text(''));

app.get('/health', (c) =>
  c.json({
    success: true,
    data: {
      status: 'ok',
      databaseConfigured: isDatabaseConfigured(),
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
// Strict sign-in gate: attempts per IP per 15 minutes come from the settings
// table (loginMax), separate from the ordinary auth bucket. Both the custom
// redirect and Better Auth's social endpoint are covered.
app.use('/api/auth/google', strictLoginRateLimit());
app.use('/api/auth/sign-in/*', strictLoginRateLimit());

app.route('/api', createRoutes(application));

// Better Auth owns the remaining /api/auth/* endpoints (get-session, sign-out,
// callback, sign-in/social). Custom auth routes above win because Hono matches
// in registration order.
app.all('/api/auth/*', async (c) => {
  const response = await auth.handler(c.req.raw);

  // Native mobile sign-in: the session cookie is set in the system browser,
  // but the Expo app cannot read that cookie jar. For deep-link callbacks
  // (goquiz://...), attach a short-lived one-time handoff code so the app can
  // exchange it for a profile and establish its own session state.
  const url = new URL(c.req.url);
  const isCallback = url.pathname.includes('/callback/');
  if (isCallback && response.status >= 300 && response.status < 400) {
    const location = response.headers.get('location');
    if (location && location.startsWith('goquiz://')) {
      try {
        // The callback response sets the session cookie; extract the token value.
        const getSetCookie = (response.headers as unknown as { getSetCookie?: () => string[] })
          .getSetCookie;
        const setCookies =
          typeof getSetCookie === 'function'
            ? getSetCookie.call(response.headers)
            : [response.headers.get('set-cookie') ?? ''];
        let sessionToken: string | null = null;
        // Prefer asking Better Auth using the Set-Cookie values (most reliable).
        const cookieHeader = setCookies
          .map((c) => c.split(';')[0])
          .filter(Boolean)
          .join('; ');
        if (cookieHeader) {
          try {
            const sessionFromResponse = await auth.api.getSession({
              headers: new Headers({ cookie: cookieHeader }),
            });
            sessionToken = sessionFromResponse?.session?.token ?? null;
          } catch {
            // ignore and try raw token extraction
          }
        }
        // Fallback: extract raw token value from cookie.
        if (!sessionToken) {
          for (const cookie of setCookies) {
            const m = cookie.match(/(?:__Secure-)?better-auth\.session_token=([^;]+)/);
            if (m?.[1]) {
              const raw = decodeURIComponent(m[1]);
              // Cookie may be "<token>.<signature>"; DB stores the token.
              sessionToken = raw.includes('.') ? raw.slice(0, raw.lastIndexOf('.')) : raw;
              break;
            }
          }
        }
        if (sessionToken) {
          const { createMobileHandoffCode } = await import(
            './modules/auth/infrastructure/mobile-handoff'
          );
          const code = createMobileHandoffCode(sessionToken);
          const next = new URL(location);
          next.searchParams.set('handoff', code);
          const headers = new Headers(response.headers);
          headers.set('location', next.toString());
          return new Response(response.body, { status: response.status, headers });
        }
      } catch {
        // Fall through to the original redirect; the app will show a clear error.
      }
    }
  }

  return response;
});

registerErrorHandler(app);

// Close the outbound agent socket cleanly so the supervisor sees an orderly
// disconnect instead of waiting for a heartbeat timeout.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    try {
      application.modules.agentBridge.stop();
    } catch {
      // Best effort on the way out.
    }
    process.exit(0);
  });
}

export default {
  port: env.port,
  // Bind to loopback only; nginx is the only public entry point. Keeps the
  // API from being reachable on its raw port even if the firewall is bypassed.
  hostname: '127.0.0.1',
  fetch: app.fetch,
  reusePort: false,
  idleTimeout: 60,
};
