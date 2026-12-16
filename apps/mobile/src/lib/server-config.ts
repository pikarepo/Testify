/**
 * Pure server-configuration logic (no storage, no platform imports), so it is
 * fully unit-testable.
 *
 * There is ONE server URL for the whole app:
 * - `apiBaseUrl` includes the `/api` suffix.
 * - Auth calls go to `{apiBaseUrl}/auth/...`.
 * - Update checks go to `{apiBaseUrl}/app/version/check` and downloads to
 *   `{apiBaseUrl}/app/version/download`.
 *
 * The server provider gives one API URL. There are no separate auth or
 * update URLs to type in.
 *
 * The record is versioned. Version 2 is the current shape. Version 1 records
 * (which had three separate URLs) are still read: only the API URL is kept,
 * and the other two fields are dropped.
 * Automatic updates default OFF: no saved record means no update requests.
 */

export const SERVER_CONFIG_KEY = 'go-quiz:server-config';
export const SERVER_CONFIG_VERSION = 2;
/** "Automatic App Updates" flag key. Only an explicit saved `true` enables it. */
export const UPDATES_ENABLED_KEY = 'go-quiz:app-updates';

/**
 * The default API URL built into this app version. This is a plain constant,
 * not an environment lookup: an environment variable can be missing in a
 * release build, and a missing value here must never stop the app from
 * starting. The value matches `EXPO_PUBLIC_API_URL` in `apps/mobile/.env`.
 */
export const BAKED_IN_API_BASE_URL = 'https://go-quiz.duckdns.org/api';

export interface ServerConfig {
  apiBaseUrl: string;
  /** True when the user saved their own value; false = baked-in default. */
  custom: boolean;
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

/** Adds the `/api` suffix when the user pasted only the host. */
export function ensureApiSuffix(normalized: string): string {
  if (normalized.endsWith('/api')) return normalized;
  return `${normalized}/api`;
}

function tryParseApiUrl(normalized: string): string | null {
  if (!/^https?:\/\//i.test(normalized)) return null;
  try {
    const url = new URL(normalized);
    // `http:///api` parses with host "api" in some runtimes, so also require a
    // non-empty segment between the scheme and the first path separator.
    const hostSegment = normalized.replace(/^https?:\/\//i, '').split('/')[0] ?? '';
    if (!url.host || !hostSegment) return null;
    return url.origin;
  } catch {
    return null;
  }
}

/**
 * Builds a config from an already-resolved absolute API base URL.
 * Throws only when called with an invalid URL by code that already checked;
 * boot code uses `validateServerConfig` and never throws.
 */
export function defaultsFromApiBaseUrl(apiBaseUrl: string): ServerConfig {
  const normalized = ensureApiSuffix(normalizeApiUrl(apiBaseUrl));
  const origin = tryParseApiUrl(normalized);
  if (!origin) {
    throw new Error(`API base URL must be an absolute http(s) URL, got "${apiBaseUrl}".`);
  }
  return { apiBaseUrl: normalized, custom: false };
}

/**
 * Parses a persisted record (already JSON-parsed).
 *
 * Version 2 is the current one-field shape. Version 1 records are accepted
 * for migration: the API URL is kept and the old auth/update fields are
 * ignored. Any other shape yields null so the caller falls back safely.
 */
export function parseServerConfig(raw: unknown): ServerConfig | null {
  if (!isRecord(raw)) return null;
  // Versions 1 and 2 are known. A missing version (a record written before
  // versioning, or a partial record) is still read when the URL itself is
  // valid: dropping a good saved URL at boot would lock the user out.
  if (raw.v !== undefined && raw.v !== 2 && raw.v !== 1) return null;
  const customValue = raw.custom;
  if (customValue !== undefined && typeof customValue !== 'boolean') return null;
  const custom = customValue === true;

  const api = readString(raw.apiBaseUrl);
  if (!api) return null;

  const apiBaseUrl = ensureApiSuffix(normalizeApiUrl(api));
  if (!tryParseApiUrl(apiBaseUrl)) return null;

  return { apiBaseUrl, custom };
}

/** The JSON record written to storage. */
export function serializeServerConfig(config: ServerConfig): Record<string, unknown> {
  return {
    v: SERVER_CONFIG_VERSION,
    custom: config.custom,
    apiBaseUrl: config.apiBaseUrl,
  };
}

/** Validates the one server URL the user typed. Local format check only. */
export function validateServerConfig(apiBaseUrl: string): ServerConfigValidation {
  const apiRaw = apiBaseUrl?.trim() ?? '';
  if (!apiRaw) return { ok: false, message: 'Server URL is required.' };

  const normalized = ensureApiSuffix(normalizeApiUrl(apiRaw));

  if (!/^https?:\/\//i.test(normalized)) {
    return { ok: false, message: 'Server URL must start with http:// or https://.' };
  }

  const origin = tryParseApiUrl(normalized);
  if (!origin) {
    // Distinguish a bad scheme (for example ftp://) from a missing host.
    if (!/^https?:\/\//i.test(normalizeApiUrl(apiRaw))) {
      return { ok: false, message: 'Server URL must start with http:// or https://.' };
    }
    return { ok: false, message: 'Server URL is not a valid URL. It must include a host.' };
  }

  return { ok: true, value: { apiBaseUrl: normalized, custom: true } };
}

/** Update check endpoint on the same API URL. */
export function updateCheckUrl(config: ServerConfig, versionCode: number): string {
  return `${config.apiBaseUrl}/app/version/check?versionCode=${versionCode}`;
}

/** Update download endpoint on the same API URL. */
export function updateDownloadUrl(config: ServerConfig): string {
  return `${config.apiBaseUrl}/app/version/download`;
}
