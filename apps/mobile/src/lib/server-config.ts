/**
 * Pure server-configuration logic (no storage, no platform imports), so it is
 * fully unit-testable.
 *
 * The app talks to three logical origins:
 * - API (`apiBaseUrl`, includes the `/api` suffix) — all data and auth calls.
 * - Auth (`authBaseUrl`) — where the Google sign-in browser flow returns.
 *   Defaults to the API origin.
 * - Updates (`updateBaseUrl`) — serves `/api/app/version/*`. Defaults to the
 *   API origin.
 *
 * All three are persisted by the user in Settings, so a domain change needs
 * no rebuild. The record is versioned (`v: 1`); unknown or old shapes parse
 * to null and the caller falls back to the baked-in defaults — migration-
 * safe by construction. Automatic updates default OFF: no saved record means
 * no update requests, ever.
 */

export const SERVER_CONFIG_KEY = 'go-quiz:server-config';
export const SERVER_CONFIG_VERSION = 1;
/** "Automatic App Updates" flag key. Only an explicit saved `true` enables it. */
export const UPDATES_ENABLED_KEY = 'go-quiz:app-updates';

export interface ServerConfig {
  apiBaseUrl: string;
  authBaseUrl: string;
  updateBaseUrl: string;
  /** True when the user saved their own values; false = baked-in defaults. */
  custom: boolean;
}

export interface ServerConfigInput {
  apiBaseUrl: string;
  authBaseUrl?: string;
  updateBaseUrl?: string;
}

export interface ServerConfigValidation {
  ok: boolean;
  message?: string;
  value?: ServerConfig;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

function readString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/** Accepts a missing scheme (`localhost:8000/api`) and trailing slashes. */
export function normalizeApiUrl(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  return withScheme.replace(/\/+$/, '');
}

function normalizeOrigin(value: string | undefined, fallbackOrigin: string): string | null {
  const trimmed = value?.trim() ?? '';
  if (!trimmed) return fallbackOrigin;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.origin;
  } catch {
    return null;
  }
}

/**
 * Builds a config from an already-resolved absolute API base URL. Auth and
 * update origins default to the API origin.
 */
export function defaultsFromApiBaseUrl(apiBaseUrl: string): ServerConfig {
  const normalized = normalizeApiUrl(apiBaseUrl);
  if (!/^https?:\/\//i.test(normalized)) {
    throw new Error(`API base URL must be an absolute http(s) URL, got "${apiBaseUrl}".`);
  }
  const url = new URL(normalized);
  // `http:///api` parses with host "api" in some runtimes, so also require a
  // non-empty segment between the scheme and the first path separator.
  const hostSegment = normalized.replace(/^https?:\/\//i, '').split('/')[0] ?? '';
  if (!url.host || !hostSegment) {
    throw new Error(`API base URL must include a host, got "${apiBaseUrl}".`);
  }
  const origin = url.origin;
  return { apiBaseUrl: normalized, authBaseUrl: origin, updateBaseUrl: origin, custom: false };
}

/**
 * Parses a persisted record (already JSON-parsed). Any shape we do not
 * recognise — older app versions, hand-edited storage — yields null so the
 * caller falls back to the baked-in defaults.
 */
export function parseServerConfig(raw: unknown): ServerConfig | null {
  if (!isRecord(raw) || raw.v !== SERVER_CONFIG_VERSION) return null;
  if (typeof raw.custom !== 'boolean') return null;

  const api = readString(raw.apiBaseUrl);
  const auth = readString(raw.authBaseUrl);
  const update = readString(raw.updateBaseUrl);
  if (!api || !auth || !update) return null;

  const apiBaseUrl = normalizeApiUrl(api);
  if (!/^https?:\/\//i.test(apiBaseUrl)) return null;

  try {
    const authUrl = new URL(auth);
    const updateUrl = new URL(update);
    if (authUrl.protocol !== 'https:' && authUrl.protocol !== 'http:') return null;
    if (updateUrl.protocol !== 'https:' && updateUrl.protocol !== 'http:') return null;
    new URL(apiBaseUrl);
  } catch {
    return null;
  }

  return { apiBaseUrl, authBaseUrl: auth, updateBaseUrl: update, custom: raw.custom };
}

/** The JSON record written to storage. */
export function serializeServerConfig(config: ServerConfig): Record<string, unknown> {
  return {
    v: SERVER_CONFIG_VERSION,
    custom: config.custom,
    apiBaseUrl: config.apiBaseUrl,
    authBaseUrl: config.authBaseUrl,
    updateBaseUrl: config.updateBaseUrl,
  };
}

/** Validates user-entered values from Settings. Empty auth/update fall back to the API origin. */
export function validateServerConfig(input: ServerConfigInput): ServerConfigValidation {
  const apiRaw = input.apiBaseUrl?.trim() ?? '';
  if (!apiRaw) return { ok: false, message: 'API URL is required.' };

  const apiBaseUrl = normalizeApiUrl(apiRaw);
  if (!/^https?:\/\//i.test(apiBaseUrl)) {
    return { ok: false, message: 'API URL must start with http:// or https://.' };
  }
  if (!/\/api$/.test(apiBaseUrl)) {
    return {
      ok: false,
      message: 'API URL must end with /api (for example https://example.com/api).',
    };
  }

  let apiOrigin: string;
  try {
    const url = new URL(apiBaseUrl);
    const hostSegment = apiBaseUrl.replace(/^https?:\/\//i, '').split('/')[0] ?? '';
    if (!url.host || !hostSegment) return { ok: false, message: 'API URL must include a host.' };
    apiOrigin = url.origin;
  } catch {
    return { ok: false, message: 'API URL is not a valid URL.' };
  }

  const authBaseUrl = normalizeOrigin(input.authBaseUrl, apiOrigin);
  if (!authBaseUrl) return { ok: false, message: 'Auth URL must be a valid http(s) origin.' };
  const updateBaseUrl = normalizeOrigin(input.updateBaseUrl, apiOrigin);
  if (!updateBaseUrl) return { ok: false, message: 'Update URL must be a valid http(s) origin.' };

  return { ok: true, value: { apiBaseUrl, authBaseUrl, updateBaseUrl, custom: true } };
}

/** Update check endpoint on the update origin. */
export function updateCheckUrl(config: ServerConfig, versionCode: number): string {
  return `${config.updateBaseUrl}/api/app/version/check?versionCode=${versionCode}`;
}

/** Update download endpoint on the update origin. */
export function updateDownloadUrl(config: ServerConfig): string {
  return `${config.updateBaseUrl}/api/app/version/download`;
}
