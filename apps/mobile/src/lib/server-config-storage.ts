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
 * Boot rule: registration must NEVER throw. If there is no saved URL and no
 * valid built-in URL, the cached config stays null and the root layout shows
 * the server setup screen instead of crashing. No network request is made
 * in that state, because the providers tree is not mounted yet.
 *
 * A previously verified saved URL is used at boot with no network test, so
 * offline users are not locked out. The server confirmation guard applies
 * when a URL is entered or changed, before it becomes the saved default.
 */

let cached: ServerConfig | null = null;
let bakedInApiBaseUrl: string | null = null;

const listeners = new Set<() => void>();

function notifyServerConfigChanged(): void {
  for (const listener of listeners) listener();
}

/** Subscribe to effective-config changes (for useSyncExternalStore in the root layout). */
export function subscribeServerConfig(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Snapshot for useSyncExternalStore. Returns null before registration or when no valid URL exists. */
export function getServerConfigSnapshot(): ServerConfig | null {
  return cached;
}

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
 * Effective config at startup. `bakedInApiBaseUrlValue` may be null when the
 * built-in URL is missing or invalid; this function never throws.
 * Saved values win over baked-in defaults. Caches the result (possibly
 * null, which means "show the setup screen") and returns it.
 */
export function resolveServerConfigForApiBaseUrl(
  bakedInApiBaseUrlValue: string | null,
): ServerConfig | null {
  bakedInApiBaseUrl = bakedInApiBaseUrlValue;

  const persisted = readPersistedServerConfig();
  if (persisted) {
    cached = persisted;
    return cached;
  }

  if (bakedInApiBaseUrlValue) {
    try {
      cached = defaultsFromApiBaseUrl(bakedInApiBaseUrlValue);
      return cached;
    } catch {
      cached = null;
      return null;
    }
  }

  cached = null;
  return null;
}

/**
 * Clears the saved URL and returns to the baked-in default built into this
 * app version. Applies it immediately. Returns null when there is no valid
 * baked-in URL; in that case the root layout shows the setup screen.
 * Never throws.
 */
export function resetServerConfigToDefaults(): ServerConfig | null {
  clearServerConfig();
  if (!bakedInApiBaseUrl) {
    cached = null;
    notifyServerConfigChanged();
    return null;
  }
  try {
    const defaults = defaultsFromApiBaseUrl(bakedInApiBaseUrl);
    return applyServerConfig(defaults);
  } catch {
    cached = null;
    notifyServerConfigChanged();
    return null;
  }
}

/** The config resolved at startup, or null when no valid URL exists yet. */
export function getEffectiveServerConfig(): ServerConfig | null {
  return cached;
}

/** Built-in URL baked into this app build, or null when missing or invalid. */
export function getBakedInApiBaseUrl(): string | null {
  if (!bakedInApiBaseUrl) return null;
  try {
    return defaultsFromApiBaseUrl(bakedInApiBaseUrl).apiBaseUrl;
  } catch {
    return null;
  }
}

/**
 * Applies a config immediately: caches it, points the HTTP client at its API
 * URL, and notifies subscribers (the root layout gate and Settings).
 */
export function applyServerConfig(config: ServerConfig): ServerConfig {
  cached = config;
  configureApiBaseUrl(config.apiBaseUrl);
  notifyServerConfigChanged();
  return config;
}

/**
 * Saves a server-confirmed config, reads it back from storage, and only
 * then applies it. If the read-back does not match, nothing is applied and
 * an error is thrown, so a failed save can never look like a success.
 * Callers must confirm the URL with the new server first (server-check.ts).
 */
export function saveAndApplyServerConfig(config: ServerConfig): ServerConfig {
  saveServerConfig(config);
  const readBack = readPersistedServerConfig();
  if (!readBack || readBack.apiBaseUrl !== config.apiBaseUrl) {
    throw new Error(
      'The phone did not save the URL. Storage failed. The URL was not applied. Try again.',
    );
  }
  return applyServerConfig(readBack);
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
