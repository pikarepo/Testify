import * as Application from 'expo-application';
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import { Platform } from 'react-native';
import {
  checksumMatches,
  decideUpdate,
  downloadedSizeMatches,
  parseReleaseCheck,
  type ReleaseMetadata,
  type UpdateDecision,
} from '@/lib/app-update-logic';
import type { ServerConfig } from '@/lib/server-config';
import { updateCheckUrl, updateDownloadUrl } from '@/lib/server-config';
import { readUpdatesEnabled } from '@/lib/server-config-storage';
import { decodeBase64ToBytes, Sha256 } from '@/lib/sha256';

/**
 * Self-hosted Android update manager.
 *
 * Contract with the server (apps/api/modules/app-release):
 * - `GET {updateBaseUrl}/api/app/version/check?versionCode=<n>` returns the
 *   active release metadata.
 * - `GET {updateBaseUrl}/api/app/version/download` streams the APK with
 *   `X-Release-Sha256` / `X-Release-Code` headers.
 *
 * Android compares `versionCode` (integer build number) only. `versionName`
 * is display text from `Application.nativeApplicationVersion`.
 *
 * Safety rules:
 * - The startup check runs once per process, only when the user enabled
 *   "Automatic App Updates" in Settings (default OFF), and only on Android.
 *   When OFF it makes zero network requests.
 * - A download is accepted only when its byte size AND its SHA-256 match the
 *   server-declared metadata. The hash is computed locally over the file.
 * - Install hands the file to Android's system installer via a FileProvider
 *   content URI. Android re-verifies the package id and signing certificate
 *   itself; a mismatched signature is rejected by the OS, never bypassed.
 */

export type AppUpdatePhase =
  'idle' | 'checking' | 'up-to-date' | 'available' | 'downloading' | 'installing' | 'error';

export interface AppUpdateState {
  phase: AppUpdatePhase;
  /** Running build numbers, for display. */
  currentVersionName: string | null;
  currentVersionCode: number | null;
  /** Latest release known to this client, when one was found. */
  release: ReleaseMetadata | null;
  decision: UpdateDecision;
  /** 0..1 download progress while phase is `downloading`. */
  progress: number;
  message: string | null;
  /** User-triggered manual checks surface errors; startup checks stay silent. */
  manual: boolean;
}

const UPDATE_FILE_NAME = 'go-quiz-update.apk';
const UNKNOWN_APP_SOURCES_ACTION = 'android.settings.MANAGE_UNKNOWN_APP_SOURCES';
const APK_MIME_TYPE = 'application/vnd.android.package-archive';
/** FLAG_GRANT_READ_URI_PERMISSION | FLAG_ACTIVITY_NEW_TASK */
const INSTALL_FLAGS = 1 | 0x10000000;
/** FLAG_ACTIVITY_NEW_TASK for the settings intent. */
const NEW_TASK_FLAG = 0x10000000;

let state: AppUpdateState = initialState();
const listeners = new Set<() => void>();
let startupCheck: Promise<void> | null = null;
let activeDownload: Promise<string> | null = null;

function initialState(): AppUpdateState {
  return {
    phase: 'idle',
    currentVersionName: Application.nativeApplicationVersion,
    currentVersionCode: parseCurrentVersionCode(),
    release: null,
    decision: 'none',
    progress: 0,
    message: null,
    manual: false,
  };
}

function parseCurrentVersionCode(): number | null {
  const raw = Application.nativeBuildVersion;
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
}

function setState(patch: Partial<AppUpdateState>): void {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

export function getAppUpdateState(): AppUpdateState {
  return state;
}

export function subscribeAppUpdate(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function currentVersionLabel(): string {
  const name = state.currentVersionName ?? 'unknown';
  const code = state.currentVersionCode;
  return code === null ? name : `${name} (${code})`;
}

let serverConfigLoader: (() => ServerConfig | null) | null = null;

/**
 * Registers how to read the effective config. Called at startup (adapter
 * registration) so the storage module stays the single source of truth;
 * Settings saves take effect on the next check without any cache to stale.
 */
export function setServerConfigLoader(loader: () => ServerConfig | null): void {
  serverConfigLoader = loader;
}

/** Effective update-server config, or null before registration ran. */
function effectiveConfig(): ServerConfig | null {
  return serverConfigLoader?.() ?? null;
}

function isAndroid(): boolean {
  return Platform.OS === 'android';
}

/**
 * Runs the single startup check. No-ops (zero requests) when automatic
 * updates are off, off Android, or when the running version is unknown.
 * Single-flight: repeat calls share the same promise. Errors are recorded
 * in state but never thrown, so startup can never break on a dead server.
 */
export function checkForUpdatesOnStartup(): Promise<void> {
  if (startupCheck) return startupCheck;
  startupCheck = runStartupCheck();
  return startupCheck;
}

async function runStartupCheck(): Promise<void> {
  if (!isAndroid() || !readUpdatesEnabled()) return;
  await checkForUpdates({ manual: false });
}

/**
 * Checks the update server once. `manual: true` (Settings "Check now")
 * records errors visibly; startup checks keep errors silent in the UI.
 * Returns the decision (`none` when the check could not run).
 */
export async function checkForUpdates(options: { manual?: boolean } = {}): Promise<UpdateDecision> {
  const manual = options.manual ?? false;
  if (!isAndroid()) {
    if (manual) {
      setState({ phase: 'error', manual, message: 'Updates are available on Android only.' });
    }
    return 'none';
  }

  const config = effectiveConfig();
  const currentCode = state.currentVersionCode ?? parseCurrentVersionCode();
  if (!config || currentCode === null) {
    if (manual) {
      setState({ phase: 'error', manual, message: 'The running app version is unknown.' });
    }
    return 'none';
  }

  setState({ phase: 'checking', manual, message: null, progress: 0 });

  try {
    const response = await fetch(updateCheckUrl(config, currentCode), {
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`Update server answered HTTP ${response.status}.`);

    const body: unknown = await response.json();
    const result = parseReleaseCheck(body);
    if (!result) throw new Error('The update server sent an unexpected response.');

    if (!result.available || !result.metadata) {
      setState({ phase: 'up-to-date', decision: 'none', release: null, message: null });
      return 'none';
    }

    const decision = decideUpdate(currentCode, result.metadata);
    if (decision === 'none') {
      setState({
        phase: 'up-to-date',
        decision,
        release: result.metadata,
        message: null,
      });
      return decision;
    }

    setState({ phase: 'available', decision, release: result.metadata, message: null });
    return decision;
  } catch (error) {
    setState({
      phase: 'error',
      manual,
      message: manual
        ? error instanceof Error
          ? error.message
          : 'The update check failed.'
        : null,
    });
    return 'none';
  }
}

async function downloadedFileUri(): Promise<string> {
  const dir = FileSystem.cacheDirectory;
  if (!dir) throw new Error('The device cache storage is not available.');
  return `${dir}${UPDATE_FILE_NAME}`;
}

async function deleteIfPresent(uri: string): Promise<void> {
  try {
    await FileSystem.deleteAsync(uri, { idempotent: true });
  } catch {
    // Nothing to clean up.
  }
}

/**
 * Downloads the active APK to the cache, verifying size and SHA-256 against
 * the release metadata before returning the file URI. A failed verification
 * deletes the file and throws; nothing unverified is ever handed to the
 * installer. Single-flight: concurrent callers share one download.
 */
export function downloadUpdate(): Promise<string> {
  if (activeDownload) return activeDownload;

  const release = state.release;
  const config = effectiveConfig();
  if (!release) return Promise.reject(new Error('No update was found. Run a check first.'));
  if (!config) return Promise.reject(new Error('No update server is configured.'));

  const promise = runDownload(release, updateDownloadUrl(config));
  activeDownload = promise;
  promise
    .catch(() => undefined)
    .finally(() => {
      activeDownload = null;
    });
  return promise;
}

async function runDownload(release: ReleaseMetadata, url: string): Promise<string> {
  const uri = await downloadedFileUri();
  await deleteIfPresent(uri);

  setState({ phase: 'downloading', progress: 0, message: null });

  const task = FileSystem.createDownloadResumable(url, uri, {}, (progress) => {
    const ratio =
      progress.totalBytesExpectedToWrite > 0
        ? progress.totalBytesWritten / progress.totalBytesExpectedToWrite
        : 0;
    setState({ progress: Math.min(1, Math.max(0, ratio)) });
  });

  let result: FileSystem.DownloadResult | undefined;
  try {
    result = await task.downloadAsync();
  } catch {
    await deleteIfPresent(uri);
    setState({
      phase: 'error',
      message: 'The download failed. Check your connection and try again.',
    });
    throw new Error('The download failed. Check your connection and try again.');
  }

  if (result?.status !== 200) {
    await deleteIfPresent(uri);
    const status = result?.status ?? 'unknown';
    setState({ phase: 'error', message: `The download failed (HTTP ${status}).` });
    throw new Error(`The download failed (HTTP ${status}).`);
  }

  const info = await FileSystem.getInfoAsync(uri);
  if (!info.exists || typeof info.size !== 'number') {
    await deleteIfPresent(uri);
    setState({ phase: 'error', message: 'The downloaded file is missing.' });
    throw new Error('The downloaded file is missing.');
  }

  if (!downloadedSizeMatches(release, info.size)) {
    await deleteIfPresent(uri);
    setState({
      phase: 'error',
      message: 'The downloaded file does not match the expected size. It was deleted.',
    });
    throw new Error('The downloaded file does not match the expected size. It was deleted.');
  }

  const digest = await sha256OfFile(uri);
  if (!checksumMatches(release, digest)) {
    await deleteIfPresent(uri);
    setState({
      phase: 'error',
      message: 'The downloaded file failed its checksum check. It was deleted.',
    });
    throw new Error('The downloaded file failed its checksum check. It was deleted.');
  }

  setState({ phase: 'available', progress: 1, message: null });
  return uri;
}

/** SHA-256 of a local file, read in base64 and hashed in memory slices. */
async function sha256OfFile(uri: string): Promise<string> {
  const base64 = await FileSystem.readAsStringAsync(uri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  const bytes = decodeBase64ToBytes(base64);
  const hasher = new Sha256();
  const slice = 1024 * 1024;
  for (let offset = 0; offset < bytes.length; offset += slice) {
    hasher.update(bytes.subarray(offset, offset + slice));
  }
  return hasher.digestHex();
}

/**
 * Hands a verified APK to Android's system installer. The file is exposed
 * through the FileProvider content URI from `getContentUriAsync`; Android
 * itself verifies package id and signature and shows its own confirmation.
 * This app never installs silently and never bypasses those checks.
 */
export async function installDownloadedUpdate(fileUri: string): Promise<void> {
  if (!isAndroid()) throw new Error('Installing updates is available on Android only.');

  setState({ phase: 'installing', message: null });
  try {
    const contentUri = await FileSystem.getContentUriAsync(fileUri);
    await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
      data: contentUri,
      type: APK_MIME_TYPE,
      flags: INSTALL_FLAGS,
    });
    setState({ phase: 'available', message: null });
  } catch (error) {
    setState({ phase: 'available', message: null });
    throw error instanceof Error ? error : new Error('The system installer could not be opened.');
  }
}

/**
 * Opens Android's "install unknown apps" settings for this app, for the case
 * where the installer refused because the permission was never granted.
 */
export async function openInstallPermissionSettings(): Promise<void> {
  const packageId = Application.applicationId;
  await IntentLauncher.startActivityAsync(UNKNOWN_APP_SOURCES_ACTION, {
    data: packageId ? `package:${packageId}` : undefined,
    flags: NEW_TASK_FLAG,
  });
}

/** Full manual flow used by Settings: check → download → verify → install. */
export async function downloadAndInstallUpdate(): Promise<void> {
  const uri = await downloadUpdate();
  await installDownloadedUpdate(uri);
}

/** Clears a finished or failed download and returns the state to idle. */
export async function resetAppUpdate(): Promise<void> {
  const uri = await downloadedFileUri().catch(() => null);
  if (uri) await deleteIfPresent(uri);
  setState({ ...initialState(), currentVersionCode: state.currentVersionCode });
}
