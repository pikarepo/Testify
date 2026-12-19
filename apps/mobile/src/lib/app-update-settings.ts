import { storageAdapter } from 'app-frontend';

/** "Automatic App Updates" flag key. Only an explicit saved `true` enables it. */
const UPDATES_ENABLED_KEY = 'go-quiz:app-updates';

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
