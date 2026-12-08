/**
 * Target resolution for the k6 suite.
 *
 * k6 has no dotenv loader, so everything is driven by `-e KEY=value` flags or
 * `__ENV`. Presets only provide sensible defaults; explicit env vars win.
 *
 * The API binds to 127.0.0.1:8000 in production and nginx is the only public
 * entry point, so `local` talks to the API directly while `staging` and
 * `production` go through the reverse proxy at `/api/*`.
 */

export interface EnvironmentConfig {
  name: string;
  apiBaseUrl: string;
  webBaseUrl: string;
  origin: string;
  /** True for the production preset or any host in PRODUCTION_HOSTS. */
  productionLike: boolean;
  /** READ_ONLY=true disables every non-GET request, whatever else is set. */
  readOnly: boolean;
  allowWrites: boolean;
  rateLimitsEnforced: boolean;
  timeout: string;
}

interface EnvironmentPreset {
  apiBaseUrl: string;
  webBaseUrl: string;
  origin: string;
  rateLimitMode: 'on' | 'off';
}

const ENVIRONMENTS: Record<string, EnvironmentPreset> = {
  local: {
    apiBaseUrl: 'http://127.0.0.1:8000',
    webBaseUrl: 'http://localhost:3000',
    origin: 'http://localhost:3000',
    rateLimitMode: 'on',
  },
  staging: {
    apiBaseUrl: 'https://staging.go-quiz.duckdns.org',
    webBaseUrl: 'https://staging.go-quiz.duckdns.org',
    origin: 'https://staging.go-quiz.duckdns.org',
    rateLimitMode: 'on',
  },
  production: {
    apiBaseUrl: 'https://go-quiz.duckdns.org',
    webBaseUrl: 'https://go-quiz.duckdns.org',
    origin: 'https://go-quiz.duckdns.org',
    rateLimitMode: 'on',
  },
};

const KNOWN_ENVIRONMENTS = Object.keys(ENVIRONMENTS);

/**
 * Production is detected by the resolved URL, not only by K6_ENV. Otherwise
 * `K6_ENV=local API_BASE_URL=https://go-quiz.duckdns.org` would happily write
 * attempts to the live database.
 */
const PRODUCTION_HOSTS = (__ENV.PRODUCTION_HOSTS || 'go-quiz.duckdns.org')
  .split(',')
  .map((entry) => entry.trim().toLowerCase())
  .filter(Boolean);

function trimSlash(value: string): string {
  return String(value || '').replace(/\/+$/, '');
}

function hostOf(url: string): string {
  const match = /^https?:\/\/([^/:]+)/i.exec(url);
  return (match?.[1] || '').toLowerCase();
}

/** k6 injects `__ENV`; the guard keeps this module importable from Bun (tests). */
function k6Env(): Record<string, string | undefined> {
  return typeof __ENV !== 'undefined' ? __ENV : {};
}

export function resolveEnvironment(
  env: Record<string, string | undefined> = k6Env(),
): EnvironmentConfig {
  const name = (env.K6_ENV || 'local').toLowerCase();
  const preset = ENVIRONMENTS[name];
  if (!preset) {
    throw new Error(`Unknown K6_ENV "${name}". Use one of: ${KNOWN_ENVIRONMENTS.join(', ')}.`);
  }

  const apiBaseUrl = trimSlash(env.API_BASE_URL || preset.apiBaseUrl);
  const webBaseUrl = trimSlash(env.WEB_BASE_URL || preset.webBaseUrl);
  if (!apiBaseUrl) {
    throw new Error('No API base URL. Set API_BASE_URL or pick a known K6_ENV.');
  }

  const productionLike = name === 'production' || PRODUCTION_HOSTS.includes(hostOf(apiBaseUrl));
  const readOnly = ['true', '1', 'yes'].includes(String(env.READ_ONLY || '').toLowerCase());

  return {
    name,
    apiBaseUrl,
    webBaseUrl,
    origin: trimSlash(env.ORIGIN || preset.origin),
    productionLike,
    readOnly,
    /**
     * Journeys that start attempts or enumerate users are writes in spirit and
     * are refused against a production-like target unless explicitly unlocked.
     * READ_ONLY is a hard override: it beats ALLOW_PRODUCTION_WRITES.
     */
    allowWrites: !readOnly && (!productionLike || env.ALLOW_PRODUCTION_WRITES === 'true'),
    /** Turn off only when the target runs with RATE_LIMIT_ENABLED=false. */
    rateLimitsEnforced: (env.RATE_LIMIT_MODE || preset.rateLimitMode) !== 'off',
    timeout: `${env.REQUEST_TIMEOUT || '30'}s`,
  };
}

export const envConfig = resolveEnvironment();
