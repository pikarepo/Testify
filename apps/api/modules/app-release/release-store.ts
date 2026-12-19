import { createHash, randomUUID } from 'node:crypto';
import { constants as fsConstants } from 'node:fs';
import {
  chmod,
  mkdir,
  open,
  readdir,
  readFile,
  rename,
  stat,
  unlink,
  writeFile,
} from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { assertValidApk, InvalidApkError } from './apk-archive';
import {
  type AndroidReleaseMetadata,
  type PublishReleaseInput,
  ReleaseError,
} from './app-release.types';

const METADATA_FILE = 'release.json';
const APK_DIRECTORY = 'apk';
const TEMP_DIRECTORY = 'tmp';
const LOCK_FILE = 'release.lock';
const STALE_TEMP_MS = 15 * 60_000;
/** Server-generated APK filenames only; uploader-supplied names are never used. */
const STORED_APK_NAME = /^\d+-[a-f0-9]{16}\.apk$/;
const SHA256_HEX = /^[a-f0-9]{64}$/;
const VERSION_NAME = /^[0-9A-Za-z][0-9A-Za-z.+-]{0,63}$/;
const MAX_VERSION_CODE = 2_100_000_000;

export interface ReleaseStoreOptions {
  /** Directory that holds the active release, its APKs and temporary files. */
  rootDir: string;
  /** Hard cap for one upload. Defaults to 150 MB. */
  maxBytes?: number;
  /** Minimum versionCode a client may keep running. Defaults to 1. */
  minimumSupportedVersionCode?: number;
  now?: () => Date;
}

export interface ActiveRelease {
  metadata: AndroidReleaseMetadata;
  file: Bun.BunFile;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

function parseMetadata(value: unknown): AndroidReleaseMetadata | null {
  if (!isRecord(value) || !isRecord(value.apk)) return null;

  const { version, versionCode, minimumSupportedVersionCode, releaseDate, apk } = value;
  const { filename, size, sha256 } = apk;

  if (typeof version !== 'string' || !VERSION_NAME.test(version)) return null;
  if (typeof versionCode !== 'number' || !Number.isInteger(versionCode)) return null;
  if (typeof minimumSupportedVersionCode !== 'number') return null;
  if (typeof releaseDate !== 'string') return null;
  if (typeof filename !== 'string' || !STORED_APK_NAME.test(filename)) return null;
  if (typeof size !== 'number' || !Number.isInteger(size) || size <= 0) return null;
  if (typeof sha256 !== 'string' || !SHA256_HEX.test(sha256)) return null;

  return {
    version,
    versionCode,
    minimumSupportedVersionCode,
    releaseDate,
    apk: { filename, size, sha256 },
  };
}

export class AndroidReleaseStore {
  private readonly rootDir: string;
  private readonly apkDir: string;
  private readonly tempDir: string;
  private readonly metadataPath: string;
  private readonly lockPath: string;
  private readonly maxBytes: number;
  private readonly minimumSupportedVersionCode: number;
  private readonly now: () => Date;

  constructor(options: ReleaseStoreOptions) {
    this.rootDir = resolve(options.rootDir);
    this.apkDir = join(this.rootDir, APK_DIRECTORY);
    this.tempDir = join(this.rootDir, TEMP_DIRECTORY);
    this.metadataPath = join(this.rootDir, METADATA_FILE);
    this.lockPath = join(this.rootDir, LOCK_FILE);
    this.maxBytes = options.maxBytes ?? 150_000_000;
    this.minimumSupportedVersionCode = options.minimumSupportedVersionCode ?? 1;
    this.now = options.now ?? (() => new Date());
  }

  /** Ensures the release directories exist with owner-only access (0700). */
  async init(): Promise<void> {
    await mkdir(this.rootDir, { recursive: true, mode: 0o700 });
    await mkdir(this.apkDir, { recursive: true, mode: 0o700 });
    await mkdir(this.tempDir, { recursive: true, mode: 0o700 });
    // mkdir modes are filtered by umask and do not touch existing directories;
    // chmod makes the minimum permissions explicit on both paths.
    await chmod(this.rootDir, 0o700);
    await chmod(this.apkDir, 0o700);
    await chmod(this.tempDir, 0o700);
  }

  /** Active metadata, or null when no valid release is published yet. */
  async readActive(): Promise<AndroidReleaseMetadata | null> {
    let raw: string;
    try {
      raw = await readFile(this.metadataPath, 'utf8');
    } catch {
      return null;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return null;
    }

    const metadata = parseMetadata(parsed);
    if (!metadata) return null;

    try {
      await stat(this.apkPathFor(metadata.apk.filename));
    } catch {
      // Metadata without its APK is not a usable release.
      return null;
    }
    return metadata;
  }

  /** Metadata plus the active file for streaming downloads. */
  async openActive(): Promise<ActiveRelease | null> {
    const metadata = await this.readActive();
    if (!metadata) return null;

    const path = this.apkPathFor(metadata.apk.filename);
    return { metadata, file: Bun.file(path) };
  }

  /**
   * Validates and atomically activates a new release. The previous APK stays
   * in place until the new metadata is committed, so a failed upload can never
   * leave clients without a downloadable build.
   */
  async publish(input: PublishReleaseInput): Promise<AndroidReleaseMetadata> {
    this.assertVersionName(input.versionName);
    this.assertVersionCode(input.versionCode);
    this.assertSha256(input.sha256);

    if (input.contentLength !== undefined && input.contentLength > this.maxBytes) {
      throw new ReleaseError(
        'RELEASE_TOO_LARGE',
        `The APK exceeds the ${this.maxBytes} byte upload limit.`,
        413,
      );
    }

    await this.init();

    const lock = await this.acquireLock();
    if (!lock) {
      throw new ReleaseError(
        'RELEASE_IN_PROGRESS',
        'Another release is being published. Try again shortly.',
        409,
      );
    }

    const tempPath = join(this.tempDir, `${randomUUID()}.apk`);
    let committedPath: string | null = null;
    let activated = false;

    try {
      const size = await this.writeUpload(tempPath, input);
      const digest = await this.sha256Of(tempPath);

      if (digest !== input.sha256.toLowerCase()) {
        throw new ReleaseError(
          'CHECKSUM_MISMATCH',
          'The uploaded APK does not match the declared SHA-256 checksum.',
          422,
        );
      }

      try {
        await assertValidApk(Bun.file(tempPath), size);
      } catch (error) {
        if (error instanceof InvalidApkError) {
          throw new ReleaseError('INVALID_APK', error.message, 422);
        }
        throw error;
      }

      const current = await this.readActive();
      this.assertNewerVersion(input.versionCode, current);

      const filename = `${input.versionCode}-${digest.slice(0, 16)}.apk`;
      committedPath = this.apkPathFor(filename);
      await rename(tempPath, committedPath);

      const metadata: AndroidReleaseMetadata = {
        version: input.versionName,
        versionCode: input.versionCode,
        minimumSupportedVersionCode: Math.min(
          Math.max(input.minimumSupportedVersionCode ?? this.minimumSupportedVersionCode, 1),
          input.versionCode,
        ),
        releaseDate: this.now().toISOString(),
        apk: { filename, size, sha256: digest },
      };

      await this.commitMetadata(metadata);
      // From here the release is live. A cleanup failure must never delete
      // the APK the new metadata points at.
      activated = true;
      await this.removeInactiveApks(filename);
      return metadata;
    } catch (error) {
      await this.removeFile(tempPath);
      if (!activated && committedPath) await this.removeFile(committedPath);
      if (error instanceof ReleaseError) throw error;
      throw new ReleaseError(
        'STORAGE_FAILURE',
        'The release could not be stored. Check server disk space and permissions.',
        500,
      );
    } finally {
      await lock.close().catch(() => undefined);
      await this.removeFile(this.lockPath);
    }
  }

  /** Deletes temporary uploads left behind by an interrupted process. */
  async cleanupStaleTemps(): Promise<void> {
    let entries: string[];
    try {
      entries = await readdir(this.tempDir);
    } catch {
      return;
    }

    const cutoff = Date.now() - STALE_TEMP_MS;
    for (const entry of entries) {
      const path = join(this.tempDir, entry);
      try {
        const info = await stat(path);
        if (info.mtimeMs < cutoff) await unlink(path);
      } catch {
        // Another request may have removed it first.
      }
    }
  }

  private apkPathFor(filename: string): string {
    if (!STORED_APK_NAME.test(filename)) {
      throw new ReleaseError('INVALID_REQUEST', 'Unsafe APK filename.', 400);
    }
    const path = resolve(this.apkDir, filename);
    if (!path.startsWith(`${resolve(this.apkDir)}/`)) {
      throw new ReleaseError('INVALID_REQUEST', 'Unsafe APK path.', 400);
    }
    return path;
  }

  private assertVersionName(value: string): void {
    if (!VERSION_NAME.test(value.trim())) {
      throw new ReleaseError(
        'INVALID_REQUEST',
        'versionName must be 1-64 characters: letters, digits, dots, plus or hyphen.',
        400,
      );
    }
  }

  private assertVersionCode(value: number): void {
    if (!Number.isInteger(value) || value < 1 || value > MAX_VERSION_CODE) {
      throw new ReleaseError(
        'INVALID_REQUEST',
        `versionCode must be an integer between 1 and ${MAX_VERSION_CODE}.`,
        400,
      );
    }
  }

  private assertSha256(value: string): void {
    if (!SHA256_HEX.test(value.toLowerCase())) {
      throw new ReleaseError('INVALID_REQUEST', 'sha256 must be 64 hexadecimal characters.', 400);
    }
  }

  /** Rejects regressions and duplicate builds instead of replacing a newer release. */
  private assertNewerVersion(versionCode: number, current: AndroidReleaseMetadata | null): void {
    if (!current) return;
    if (versionCode === current.versionCode) {
      throw new ReleaseError(
        'VERSION_CONFLICT',
        `versionCode ${versionCode} is already the active release.`,
        409,
      );
    }
    if (versionCode < current.versionCode) {
      throw new ReleaseError(
        'VERSION_CONFLICT',
        `versionCode ${versionCode} is older than the active release (${current.versionCode}).`,
        409,
      );
    }
  }

  private async acquireLock() {
    try {
      return await open(
        this.lockPath,
        fsConstants.O_CREAT | fsConstants.O_EXCL | fsConstants.O_WRONLY,
        0o600,
      );
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'EEXIST') return null;
      throw new ReleaseError('STORAGE_FAILURE', 'Could not create the release lock.', 500);
    }
  }

  private async writeUpload(path: string, input: PublishReleaseInput): Promise<number> {
    const handle = await open(path, 'w', 0o600);
    let size = 0;

    try {
      for await (const chunk of input.body) {
        size += chunk.byteLength;
        if (size > this.maxBytes) {
          throw new ReleaseError(
            'RELEASE_TOO_LARGE',
            `The APK exceeds the ${this.maxBytes} byte upload limit.`,
            413,
          );
        }
        await handle.write(chunk);
      }
    } finally {
      await handle.close();
    }

    if (size === 0) {
      throw new ReleaseError('INVALID_REQUEST', 'The uploaded APK is empty.', 400);
    }
    return size;
  }

  private async sha256Of(path: string): Promise<string> {
    const file = Bun.file(path);
    const hash = createHash('sha256');
    for await (const chunk of file.stream()) {
      hash.update(chunk);
    }
    return hash.digest('hex');
  }

  /** Writes metadata beside the release and renames it into place atomically. */
  private async commitMetadata(metadata: AndroidReleaseMetadata): Promise<void> {
    const tempPath = join(this.tempDir, `${randomUUID()}.json`);
    await writeFile(tempPath, `${JSON.stringify(metadata, null, 2)}\n`, { mode: 0o600 });
    await rename(tempPath, this.metadataPath);
  }

  /** Keeps only the APK the active metadata points at. */
  private async removeInactiveApks(keep: string): Promise<void> {
    let entries: string[];
    try {
      entries = await readdir(this.apkDir);
    } catch {
      return;
    }

    for (const entry of entries) {
      if (entry !== keep) await this.removeFile(join(this.apkDir, entry));
    }
  }

  private async removeFile(path: string): Promise<void> {
    try {
      await unlink(path);
    } catch {
      // Already gone.
    }
  }
}
