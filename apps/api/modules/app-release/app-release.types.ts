/** Active production Android release, as stored on the server and served publicly. */
export interface AndroidReleaseMetadata {
  /** Semantic version for display only (`1.5.0`). */
  version: string;
  /** Android versionCode. The only value used for update comparisons. */
  versionCode: number;
  /** Clients below this versionCode are told to update. */
  minimumSupportedVersionCode: number;
  /** ISO-8601 publication time. */
  releaseDate: string;
  apk: {
    /** Server-generated storage filename. Never taken from the uploader. */
    filename: string;
    size: number;
    sha256: string;
  };
}

export interface PublishReleaseInput {
  versionName: string;
  versionCode: number;
  sha256: string;
  minimumSupportedVersionCode?: number;
  /** Request body stream; the store never buffers the whole APK in memory. */
  body: AsyncIterable<Uint8Array>;
  contentLength?: number;
}

export type PublishFailureCode =
  | 'INVALID_REQUEST'
  | 'RELEASE_IN_PROGRESS'
  | 'RELEASE_TOO_LARGE'
  | 'INVALID_APK'
  | 'CHECKSUM_MISMATCH'
  | 'VERSION_CONFLICT'
  | 'STORAGE_FAILURE';

export class ReleaseError extends Error {
  constructor(
    public readonly code: PublishFailureCode,
    message: string,
    public readonly status: 400 | 409 | 413 | 422 | 424 | 500 = 400,
  ) {
    super(message);
    this.name = 'ReleaseError';
  }
}
