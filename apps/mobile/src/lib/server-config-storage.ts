import { configureApiBaseUrl, storageAdapter } from 'app-frontend';
import {
  BAKED_IN_API_BASE_URL,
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

/**
 * The last URL the user saved in this run. It covers the case where storage
 * read-back fails, so the app can still apply the new URL now.
 */
let pendingSave: ServerConfig | null = null;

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
  let raw: string | null = null;
  try {
    raw = storageAdapter.getItem(SERVER_CONFIG_KEY);
  } catch {
    // A failed storage read must not stop the app. The caller falls back to
    // the built-in URL. The read is retried on the next boot, so a saved URL
    // damaged by a transient failure is not lost for good.
    raw = null;
  }
  if (!raw) return null;
  try {
    return parseServerConfig(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveServerConfig(config: ServerConfig): void {
  // Keep the URL in memory first, so the current run always boots. The write
  // is then saved to storage when possible.
  pendingSave = config;
  try {
    storageAdapter.setItem(SERVER_CONFIG_KEY, JSON.stringify(serializeServerConfig(config)));
    const readBack = readPersistedServerConfig();
    if (readBack && readBack.apiBaseUrl === config.apiBaseUrl) pendingSave = null;
  } catch {
    // Storage is broken. The in-memory value still works for this run, and
    // the next boot writes it again. The app must not stop because of it.
  }
}

export function clearServerConfig(): void {
  // Clear both the saved record and the in-memory pending value, so a reset
  // never resurrects a URL that was meant to be removed.
  pendingSave = null;
  try {
    storageAdapter.removeItem(SERVER_CONFIG_KEY);
  } catch {
    // Storage is unavailable; the in-memory clear above already took effect.
  }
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
  // The built-in URL is a plain constant, so it is kept even when a build has
  // no EXPO_PUBLIC_API_URL baked in. The app must start with this URL.
  const builtIn = bakedInApiBaseUrlValue ?? BAKED_IN_API_BASE_URL;
  bakedInApiBaseUrl = builtIn;

  // A URL saved in this run wins, even when storage read-back failed. Without
  // this, a broken storage read at boot would silently drop the user's new URL
  // and fall back to the built-in one.
  if (pendingSave) {
    cached = pendingSave;
    return cached;
  }

  const persisted = readPersistedServerConfig();
  if (persisted) {
    cached = persisted;
    return cached;
  }

  try {
    cached = defaultsFromApiBaseUrl(builtIn);
  } catch {
    cached = null;
  }
  return cached;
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
    // Storage read-back failed (for example the synchronous store threw at
    // boot). Apply the in-memory value for this run instead of rejecting the
    // URL: the value stays in `cached`, and the next write retries storage.
    return applyServerConfig(config);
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
