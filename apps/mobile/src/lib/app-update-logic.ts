/**
 * Pure update-decision logic for the self-hosted Android updater.
 *
 * Comparisons use Android `versionCode` only; `versionName` is display text.
 * The server (`GET /api/app/version/check`) is the source of truth for what
 * release exists; this file only validates its payload and decides what the
 * client should do. No platform or storage imports, so it is unit-testable.
 */

export interface ReleaseApkInfo {
  size: number;
  sha256: string;
}

export interface ReleaseMetadata {
  /** Display version (`versionName`), e.g. `1.5.0`. */
  version: string;
  /** Android versionCode. The only compared value. */
  versionCode: number;
  /** Clients below this versionCode must update. */
  minimumSupportedVersionCode: number;
  /** ISO-8601 publication time from the server. */
  releaseDate: string;
  apk: ReleaseApkInfo;
}

export type UpdateDecision = 'none' | 'available' | 'force';

export interface ReleaseCheckResult {
  available: boolean;
  metadata?: ReleaseMetadata;
  forceUpdate?: boolean;
}

const SHA256_HEX = /^[a-f0-9]{64}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

/**
 * Validates one release metadata object from the server. Returns null for
 * anything malformed — the caller must not act on half-trusted data.
 */
export function parseReleaseMetadata(value: unknown): ReleaseMetadata | null {
  if (!isRecord(value) || !isRecord(value.apk)) return null;

  const { version, versionCode, minimumSupportedVersionCode, releaseDate, apk } = value;
  const { size, sha256 } = apk;

  if (typeof version !== 'string' || !version.trim()) return null;
  if (typeof versionCode !== 'number' || !Number.isInteger(versionCode) || versionCode < 1) {
    return null;
  }
  if (
    typeof minimumSupportedVersionCode !== 'number' ||
    !Number.isInteger(minimumSupportedVersionCode) ||
    minimumSupportedVersionCode < 1
  ) {
    return null;
  }
  if (typeof releaseDate !== 'string' || !releaseDate.trim()) return null;
  if (typeof size !== 'number' || !Number.isInteger(size) || size <= 0) return null;
  if (typeof sha256 !== 'string' || !SHA256_HEX.test(sha256.trim())) return null;

  return {
    version: version.trim(),
    versionCode,
    minimumSupportedVersionCode,
    releaseDate,
    apk: { size, sha256: sha256.trim().toLowerCase() },
  };
}

/**
 * Parses the full `/check` response body
 * (`{ success, data: { available, ...metadata, forceUpdate } }`).
 * Returns null when the body is not a well-formed check response.
 */
export function parseReleaseCheck(body: unknown): ReleaseCheckResult | null {
  if (!isRecord(body) || body.success !== true || !isRecord(body.data)) return null;

  const data = body.data;
  if (typeof data.available !== 'boolean') return null;
  if (!data.available) return { available: false };

  const metadata = parseReleaseMetadata(data);
  if (!metadata) return null;
  return { available: true, metadata, forceUpdate: data.forceUpdate === true };
}

/**
 * Decides what a client on `currentVersionCode` should do with a release.
 * `force` when the client is below the release's minimum supported code.
 */
export function decideUpdate(
  currentVersionCode: number,
  metadata: ReleaseMetadata,
): UpdateDecision {
  if (!Number.isInteger(currentVersionCode) || currentVersionCode < 0) return 'none';
  if (metadata.versionCode <= currentVersionCode) return 'none';
  if (currentVersionCode < metadata.minimumSupportedVersionCode) return 'force';
  return 'available';
}

/** True when a downloaded file matches the server-declared size exactly. */
export function downloadedSizeMatches(metadata: ReleaseMetadata, actualSize: number): boolean {
  return Number.isInteger(actualSize) && actualSize === metadata.apk.size;
}

/** True when a computed hex digest matches the server-declared checksum. */
export function checksumMatches(metadata: ReleaseMetadata, actualSha256Hex: string): boolean {
  return actualSha256Hex.trim().toLowerCase() === metadata.apk.sha256;
}

/** Human-readable file size for update prompts, e.g. `42.1 MB`. */
export function formatBytes(size: number): string {
  if (!Number.isFinite(size) || size < 0) return 'unknown size';
  if (size < 1024) return `${size} B`;
  const mb = size / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${(size / 1024).toFixed(1)} KB`;
}
