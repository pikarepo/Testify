import { configureApiBaseUrl, storageAdapter } from 'app-frontend';
import {
  defaultsFromApiBaseUrl,
  parseServerConfig,
  SERVER_CONFIG_KEY,
  type ServerConfig,
  serializeServerConfig,
  UPDATES_ENABLED_KEY,
} from './server-config';

/**
 * Storage side of `server-config.ts`. Must be called only after the mobile
 * storage adapter is registered (the root layout does this before any other
 * code runs).
 *
 * `resolveServerConfigForApiBaseUrl` is the one entry point used at startup:
 * the user's saved values win, otherwise the baked-in defaults from
 * `EXPO_PUBLIC_API_URL` apply. The result is cached here so the update
 * manager and Settings always agree on the effective URLs.
 */

let cached: ServerConfig | null = null;
let bakedInApiBaseUrl: string | null = null;

/** Persisted user config, or null when the user never saved custom values. */
export function readPersistedServerConfig(): ServerConfig | null {
  const raw = storageAdapter.getItem(SERVER_CONFIG_KEY);
  if (!raw) return null;
  try {
    return parseServerConfig(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveServerConfig(config: ServerConfig): void {
  storageAdapter.setItem(SERVER_CONFIG_KEY, JSON.stringify(serializeServerConfig(config)));
}

export function clearServerConfig(): void {
  storageAdapter.removeItem(SERVER_CONFIG_KEY);
}

/**
 * Effective config at startup. `bakedInApiBaseUrl` is the already-resolved
 * `EXPO_PUBLIC_API_URL` value. Caches the result and returns it.
 */
export function resolveServerConfigForApiBaseUrl(bakedInApiBaseUrlValue: string): ServerConfig {
  bakedInApiBaseUrl = bakedInApiBaseUrlValue;
  cached = readPersistedServerConfig() ?? defaultsFromApiBaseUrl(bakedInApiBaseUrlValue);
  return cached;
}

/**
 * Clears the saved URLs and returns to the baked-in defaults built into
 * this app version. Applies them immediately. Throws if startup
 * registration has not run (there is no baked-in URL to fall back to).
 */
export function resetServerConfigToDefaults(): ServerConfig {
  if (!bakedInApiBaseUrl) {
    throw new Error('Server config is not ready yet. Restart the app and try again.');
  }
  clearServerConfig();
  const defaults = defaultsFromApiBaseUrl(bakedInApiBaseUrl);
  return applyServerConfig(defaults);
}

/** The config resolved at startup, or null before registration ran. */
export function getEffectiveServerConfig(): ServerConfig | null {
  return cached;
}

/**
 * Applies a config immediately: caches it and points the HTTP client at its
 * API URL. Called by Settings on save/reset so no restart is needed.
 */
export function applyServerConfig(config: ServerConfig): ServerConfig {
  cached = config;
  configureApiBaseUrl(config.apiBaseUrl);
  return config;
}

/**
 * "Automatic App Updates" flag. Default OFF: only an explicit saved `true`
 * enables the one startup check. Anything else (missing key, old shapes) is
 * OFF, so an upgrade can never silently start making requests.
 */
export function readUpdatesEnabled(): boolean {
  return storageAdapter.getItem(UPDATES_ENABLED_KEY) === 'true';
}

export function saveUpdatesEnabled(enabled: boolean): void {
  storageAdapter.setItem(UPDATES_ENABLED_KEY, enabled ? 'true' : 'false');
}
