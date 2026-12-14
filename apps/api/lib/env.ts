import { normalizeEmailDomain } from 'app-shared';

function positiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : fallback;
}

function csv(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

/**
 * Supabase service-role keys are either the newer `sb_secret_...` form or a
 * legacy JWT whose payload has `role: service_role`. Publishable/anon keys must
 * never be used by the server: PostgREST will reject profile writes with RLS.
 */
export function isServiceRoleKey(key: string | undefined): boolean {
  const value = key?.trim() ?? '';
  if (!value) return false;
  if (value.startsWith('sb_secret_')) return true;
  if (value.startsWith('sb_publishable_')) return false;

  const parts = value.split('.');
  if (parts.length !== 3 || !parts[1]) return false;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return payload?.role === 'service_role';
  } catch {
    return false;
  }
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT ?? 8000),
  supabaseUrl: process.env.SUPABASE_URL ?? '',
  supabaseSecretKey: process.env.SUPABASE_SECRET_KEY ?? '',
  /** Publishable/anon key: safe in the OAuth redirect URL. */
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY ?? '',
  databaseUrl: process.env.DATABASE_URL ?? '',
  databasePoolMax: positiveInt(process.env.DATABASE_POOL_MAX, 10),
  betterAuthSecret: process.env.BETTER_AUTH_SECRET ?? '',
  betterAuthUrl: (process.env.BETTER_AUTH_URL ?? process.env.APP_URL ?? '').replace(/\/$/, ''),
  googleClientId: process.env.GOOGLE_CLIENT_ID ?? '',
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET ?? '',
  storageDriver: process.env.STORAGE_DRIVER === 's3' ? 's3' : 'local',
  storageRoot: process.env.STORAGE_ROOT ?? '',
  /** Public origin used for OAuth return URLs, e.g. http://localhost:8000. */
  appUrl: (process.env.APP_URL ?? '').replace(/\/$/, ''),
  corsOrigins: csv(process.env.CORS_ORIGIN),
  adminBootstrapEmails: csv(process.env.ADMIN_BOOTSTRAP_EMAILS).map((email) => email.toLowerCase()),
  allowedEmailDomains: csv(process.env.ALLOWED_EMAIL_DOMAINS).map(normalizeEmailDomain),
  redisUrl: process.env.REDIS_URL ?? '',
  trustProxy: process.env.TRUST_PROXY === 'true',
  /** Reverse proxies in front of the API; only the hops they append are trusted. */
  trustedProxyHops: positiveInt(process.env.TRUSTED_PROXY_HOPS, 1),
  rateLimitPrefix: process.env.RATE_LIMIT_PREFIX ?? 'physics:rl',
  rateLimitEnabled: process.env.RATE_LIMIT_ENABLED !== 'false',
  rateLimitWindowMs: positiveInt(process.env.RATE_LIMIT_WINDOW_MS, 60_000),
  rateLimitMax: positiveInt(process.env.RATE_LIMIT_MAX, 120),
  rateLimitIpMax: positiveInt(process.env.RATE_LIMIT_IP_MAX, 300),
  rateLimitOverallMax: positiveInt(process.env.RATE_LIMIT_OVERALL_MAX, 2_000),
  rateLimitAuthMax: positiveInt(process.env.RATE_LIMIT_AUTH_MAX, 30),
  rateLimitLoginMax: positiveInt(process.env.RATE_LIMIT_LOGIN_MAX, 30),
  rateLimitSubmitMax: positiveInt(process.env.RATE_LIMIT_SUBMIT_MAX, 10),
  rateLimitFailOpen: process.env.RATE_LIMIT_FAIL_OPEN !== 'false',

  // ── Agent bridge (Main <-> Agent Server, WebSocket only) ──────────────────
  /** Loopback WS endpoint of the Agent Server, e.g. ws://127.0.0.1:8787/ws. */
  agentServerUrl: process.env.AGENT_SERVER_URL ?? '',
  /** Shared machine token for the Main <-> Agent handshake. Rotatable by env. */
  agentBridgeToken: process.env.AGENT_BRIDGE_TOKEN ?? '',
  agentMinQuestionsPerJob: positiveInt(process.env.AGENT_MIN_QUESTIONS_PER_JOB, 1),
  agentMaxQuestionsPerJob: positiveInt(process.env.AGENT_MAX_QUESTIONS_PER_JOB, 2_000),
  /** Hard cap on a verified result payload before parsing. */
  agentMaxPayloadChars: positiveInt(process.env.AGENT_MAX_PAYLOAD_CHARS, 8_000_000),
  /** How long a submitted result may wait for verification + import. */
  agentJobTimeoutMs: positiveInt(process.env.AGENT_JOB_TIMEOUT_MS, 900_000),

  // ── Android self-hosted release (app update server) ───────────────────────
  /**
   * Directory that stores the active APK and `release.json`. Defaults to
   * `apps/api/.local/android-release` so local runs work with no config.
   * Production must point at durable storage that survives deploys.
   */
  androidReleaseDir: process.env.ANDROID_RELEASE_DIR ?? '',
  /**
   * Bearer token the CI publish step must present. Empty means publishing is
   * disabled (every publish is rejected); the public check/download routes
   * keep working so value is never taken down by a missing token.
   */
  androidReleaseToken: process.env.ANDROID_RELEASE_TOKEN ?? '',
  /** Lowest versionCode a client may stay on. Sent to clients, not enforced here. */
  androidReleaseMinVersionCode: positiveInt(process.env.ANDROID_RELEASE_MIN_VERSION_CODE, 1),
  /** Hard cap for one uploaded APK. Defaults to 150 MB. */
  androidReleaseMaxBytes: positiveInt(process.env.ANDROID_RELEASE_MAX_BYTES, 150_000_000),
};

/** Dev-only fallback; deployments should set CORS_ORIGIN explicitly. */
export const DEFAULT_CORS_ORIGINS: readonly string[] = [
  'http://localhost:3000',
  'http://localhost:8000',
];

/**
 * CORS runs with credentials, so an origin must be explicitly allowed before
 * its value can be reflected in Access-Control-Allow-Origin.
 */
export function resolveCorsOrigin(
  origin: string | undefined,
  allowed: readonly string[] = env.corsOrigins.length > 0 ? env.corsOrigins : DEFAULT_CORS_ORIGINS,
): string | undefined {
  if (!origin) return allowed[0];
  return allowed.includes(origin) ? origin : undefined;
}

export function isGoogleConfigured(): boolean {
  const configured = (value: string): boolean => Boolean(value && value !== 'replace-me');
  return Boolean(
    configured(env.googleClientId) &&
      configured(env.googleClientSecret) &&
      env.betterAuthSecret &&
      env.betterAuthUrl,
  );
}

export function isDatabaseConfigured(): boolean {
  return Boolean(env.databaseUrl);
}

export function isRedisConfigured(): boolean {
  return Boolean(env.redisUrl);
}

/**
 * The bridge only dials out when both the URL and the machine token are set.
 * Without them the module still boots and serves routes with `connected: false`
 * so a missing agent can never stop the Main Server from starting.
 */
export function isAgentBridgeConfigured(): boolean {
  return Boolean(env.agentServerUrl && env.agentBridgeToken);
}

export function isBootstrapAdmin(email: string): boolean {
  return env.adminBootstrapEmails.includes(email.trim().toLowerCase());
}
