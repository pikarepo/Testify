/**
 * Client logic for the public Android download page. The version API is the
 * source of truth for the active APK: this module only reads its answers,
 * checks them, and downloads the file. No version or filename is hardcoded.
 */

export const LATEST_RELEASE_PATH = '/api/app/version/latest';
export const DOWNLOAD_PATH = '/api/app/version/download';

/** Response of `GET /api/app/version/latest` when a release is published. */
export interface LatestAndroidRelease {
  version: string;
  versionCode: number;
  minimumSupportedVersionCode: number;
  releaseDate: string;
  downloadUrl: string;
  apk: { size: number; sha256: string };
}

export class ReleaseError extends Error {
  constructor(
    public readonly kind: 'unavailable' | 'failed',
    message: string,
  ) {
    super(message);
    this.name = 'ReleaseError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function positiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

/**
 * Narrow an unknown JSON body to a release, or throw. A body we cannot
 * understand must never produce a download button.
 */
export function parseLatestRelease(body: unknown): LatestAndroidRelease {
  if (!isRecord(body) || body.success !== true || !isRecord(body.data)) {
    throw new ReleaseError('failed', 'The release information was not in the expected format.');
  }
  const data = body.data;
  const apk = data.apk;
  if (
    typeof data.version !== 'string' ||
    data.version.trim() === '' ||
    !positiveInt(data.versionCode) ||
    !positiveInt(data.minimumSupportedVersionCode) ||
    typeof data.releaseDate !== 'string' ||
    Number.isNaN(Date.parse(data.releaseDate)) ||
    typeof data.downloadUrl !== 'string' ||
    !data.downloadUrl.startsWith('/') ||
    data.downloadUrl.includes('://') ||
    !isRecord(apk) ||
    !positiveInt(apk.size) ||
    typeof apk.sha256 !== 'string' ||
    !/^[a-fA-F0-9]{64}$/.test(apk.sha256)
  ) {
    throw new ReleaseError('failed', 'The release information was incomplete.');
  }
  return {
    version: data.version,
    versionCode: data.versionCode,
    minimumSupportedVersionCode: data.minimumSupportedVersionCode,
    releaseDate: data.releaseDate,
    downloadUrl: data.downloadUrl,
    apk: { size: apk.size, sha256: apk.sha256 },
  };
}

export type ReleaseFetch =
  | { status: 'ready'; release: LatestAndroidRelease }
  | { status: 'unavailable' }
  | { status: 'failed' };

/** Read the active release. A 404 means nothing is published yet, not an error. */
export async function fetchLatestRelease(
  fetcher: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<ReleaseFetch> {
  let response: Response;
  try {
    response = await fetcher(LATEST_RELEASE_PATH, {
      headers: { Accept: 'application/json' },
      signal,
    });
  } catch {
    return { status: 'failed' };
  }
  if (response.status === 404) return { status: 'unavailable' };
  if (!response.ok) return { status: 'failed' };
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return { status: 'failed' };
  }
  try {
    return { status: 'ready', release: parseLatestRelease(body) };
  } catch {
    return { status: 'failed' };
  }
}

/** Percent complete for a byte count, or null while the total is unknown. */
export function downloadPercent(received: number, total: number | null): number | null {
  if (total === null || total <= 0) return null;
  return Math.min(100, Math.round((received / total) * 100));
}

/** Human-readable APK size, e.g. `24.6 MB`. */
export function formatApkSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 10 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

/** `2026-01-05` style date for a release, in the page locale. */
export function formatReleaseDate(iso: string, locale: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(locale, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function shortChecksum(sha256: string): string {
  return sha256.length > 16 ? `${sha256.slice(0, 16)}…` : sha256;
}

const APK_CONTENT_TYPE = 'application/vnd.android.package-archive';

/**
 * Download the active APK with progress. The digest and size from the
 * release record are checked before the file is handed to the browser, so a
 * truncated or altered file is never saved as the app.
 */
export async function downloadReleaseApk(
  release: LatestAndroidRelease,
  onProgress: (received: number, total: number | null) => void,
  fetcher: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<{ blob: Blob; filename: string }> {
  const response = await fetcher(DOWNLOAD_PATH, { signal });
  if (!response.ok) {
    throw new ReleaseError(
      response.status === 404 ? 'unavailable' : 'failed',
      'The APK could not be downloaded.',
    );
  }
  const contentType = (response.headers.get('content-type') ?? '').split(';')[0]?.trim();
  if (contentType !== APK_CONTENT_TYPE) {
    throw new ReleaseError('failed', 'The server did not send an Android package.');
  }
  const headerSha = response.headers.get('x-release-sha256')?.trim().toLowerCase();
  if (headerSha !== release.apk.sha256.toLowerCase()) {
    throw new ReleaseError('failed', 'The download did not match the published release.');
  }
  const headerSize = Number(response.headers.get('content-length'));
  const total = Number.isInteger(headerSize) && headerSize > 0 ? headerSize : release.apk.size;

  if (!response.body) {
    const blob = await response.blob();
    if (blob.size !== release.apk.size) {
      throw new ReleaseError('failed', 'The download was incomplete. Try again.');
    }
    await assertChecksum(blob, release.apk.sha256);
    onProgress(blob.size, total);
    return { blob, filename: apkFilename(release) };
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      received += value.byteLength;
      onProgress(received, total);
    }
  }
  if (received !== release.apk.size) {
    throw new ReleaseError('failed', 'The download was incomplete. Try again.');
  }
  const blob = new Blob(chunks as BlobPart[], { type: APK_CONTENT_TYPE });
  await assertChecksum(blob, release.apk.sha256);
  return { blob, filename: apkFilename(release) };
}

/** Save a downloaded APK through the browser's own download handling. */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/** Display-only name; the server path and stored filename stay server-side. */
export function apkFilename(release: LatestAndroidRelease): string {
  return `go-quiz-android-${release.versionCode}.apk`;
}

async function assertChecksum(blob: Blob, expectedSha256: string): Promise<void> {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  const actual = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (actual !== expectedSha256.toLowerCase()) {
    throw new ReleaseError('failed', 'The downloaded file failed its checksum. Try again.');
  }
}
