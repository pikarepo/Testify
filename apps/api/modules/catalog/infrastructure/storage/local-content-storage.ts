import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { BadRequestError, NotFoundError } from 'app-domain';
import { sign, verify } from 'hono/jwt';
import { env } from '../../../../lib/env';
import type {
  ContentStorage,
  SignedContent,
  StoredContent,
} from '../../application/ports/content-storage';

const MAX_PDF_BYTES = 15 * 1024 * 1024;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_ZIP_BYTES = 50 * 1024 * 1024;
const ZIP_MIME_TYPES = new Set(['application/zip', 'application/x-zip-compressed', '']);
const SIGNED_URL_SECONDS = 60 * 60;

const MIME_BY_EXTENSION: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.zip': 'application/zip',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

const EXTENSION_BY_MIME: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'application/zip': 'zip',
  'application/x-zip-compressed': 'zip',
};

const ZIP_SIGNATURES: number[][] = [
  [0x50, 0x4b, 0x03, 0x04], // local file header
  [0x50, 0x4b, 0x05, 0x06], // empty archive
  [0x50, 0x4b, 0x07, 0x08], // spanned archive
];

const SIGNATURES: Record<string, number[][]> = {
  'application/pdf': [[0x25, 0x50, 0x44, 0x46]], // %PDF
  'image/png': [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  'image/jpeg': [[0xff, 0xd8, 0xff]],
  'image/gif': [[0x47, 0x49, 0x46, 0x38]], // GIF8
  'image/webp': [[0x52, 0x49, 0x46, 0x46]], // RIFF (WEBP marker checked below)
  'application/zip': ZIP_SIGNATURES,
  'application/x-zip-compressed': ZIP_SIGNATURES,
};

function startsWith(bytes: Uint8Array, signature: number[]): boolean {
  return (
    bytes.length >= signature.length && signature.every((byte, index) => bytes[index] === byte)
  );
}

/**
 * The declared MIME type and the filename both come from the client. Verify the
 * bytes against the declared type so a script or SVG payload can never be
 * stored as a PDF/image and later served back to a browser.
 */
function assertSignature(bytes: Uint8Array, mimeType: string, kind: string): void {
  const signatures = SIGNATURES[mimeType] ?? ZIP_SIGNATURES;
  const matches =
    signatures.some((signature) => startsWith(bytes, signature)) &&
    (mimeType !== 'image/webp' || String.fromCharCode(...bytes.subarray(8, 12)) === 'WEBP');
  if (!matches) {
    throw new BadRequestError(`The uploaded file is not a valid ${kind}.`);
  }
}

function normalizeFolder(folder: string): string {
  return folder.replace(/^\/+|\/+$/g, '') || 'misc';
}

function mimeForPath(path: string): string {
  return MIME_BY_EXTENSION[extname(path).toLowerCase()] ?? 'application/octet-stream';
}

/** Storage internals are logged for operators, never returned to clients. */
function uploadFailure(kind: string, path: string, error: unknown): BadRequestError {
  console.warn(
    `[catalog] ${kind} upload failed for ${path}:`,
    error instanceof Error ? error.message : String(error),
  );
  return new BadRequestError(`Could not upload the ${kind}. Please try again.`);
}

export interface LocalContentStorageOptions {
  root?: string;
  secret?: string;
  baseUrl?: string;
}

/**
 * Local filesystem backend. Keys are preserved exactly as the old bucket keys
 * (`{folder}/pdf/{uuid}.ext`, `.../images/...`, `.../archives/...`) beneath
 * `STORAGE_ROOT`. Downloads stay authenticated: `signedUrl` returns a one-hour
 * capability URL handled by `/api/content/signed`.
 */
export class LocalContentStorage implements ContentStorage {
  private readonly root: string;
  private readonly secret: string;
  private readonly baseUrl: string;

  constructor(options: LocalContentStorageOptions = {}) {
    this.root = resolve(options.root ?? (env.storageRoot || join(process.cwd(), '.local/storage')));
    const secret = options.secret ?? env.betterAuthSecret;
    if (!secret) {
      if (env.nodeEnv === 'production') {
        throw new Error('BETTER_AUTH_SECRET is required to sign content URLs in production.');
      }
      this.secret = 'dev-only-content-signing-secret';
    } else {
      this.secret = secret;
    }
    this.baseUrl = (
      options.baseUrl ??
      (env.appUrl || env.betterAuthUrl || 'http://localhost:8000')
    ).replace(/\/$/, '');
  }

  private absolutePath(path: string): string {
    if (
      !path ||
      path.startsWith('/') ||
      path.includes('..') ||
      path.includes('\\') ||
      path.includes('\0')
    ) {
      throw new BadRequestError('Invalid content path.');
    }
    const full = resolve(this.root, path);
    if (!full.startsWith(`${this.root}${sep}`)) {
      throw new BadRequestError('Invalid content path.');
    }
    return full;
  }

  private async write(path: string, bytes: ArrayBuffer, kind: string): Promise<void> {
    try {
      const full = this.absolutePath(path);
      await mkdir(join(full, '..'), { recursive: true });
      await writeFile(full, Buffer.from(bytes), { flag: 'wx' });
    } catch (error) {
      if (error instanceof BadRequestError) throw error;
      throw uploadFailure(kind, path, error);
    }
  }

  async uploadPdf(folder: string, file: File): Promise<StoredContent> {
    if (file.type && file.type !== 'application/pdf') {
      throw new BadRequestError('Only PDF files can be uploaded.');
    }
    if (file.size > MAX_PDF_BYTES) {
      throw new BadRequestError('PDF files must be 15 MB or smaller.');
    }

    const buffer = await file.arrayBuffer();
    assertSignature(new Uint8Array(buffer), 'application/pdf', 'PDF');
    const path = `${normalizeFolder(folder)}/pdf/${crypto.randomUUID()}.pdf`;
    await this.write(path, buffer, 'PDF');
    return { path, mimeType: 'application/pdf', sizeBytes: file.size };
  }

  private static readonly ALLOWED_IMAGE_TYPES = new Set([
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
  ]);

  async uploadImage(folder: string, file: File): Promise<StoredContent> {
    if (!LocalContentStorage.ALLOWED_IMAGE_TYPES.has(file.type)) {
      throw new BadRequestError('Choose an image file (PNG, JPEG, WebP or GIF).');
    }
    if (file.size > MAX_IMAGE_BYTES) {
      throw new BadRequestError('Images must be 10 MB or smaller.');
    }

    const mimeType = file.type;
    const buffer = await file.arrayBuffer();
    assertSignature(new Uint8Array(buffer), mimeType, 'image');
    const extension = EXTENSION_BY_MIME[mimeType] ?? 'png';
    const path = `${normalizeFolder(folder)}/images/${crypto.randomUUID()}.${extension}`;
    await this.write(path, buffer, 'image');
    return { path, mimeType, sizeBytes: file.size };
  }

  /** Archives keep the same private root as PDFs, under `archives/`. */
  async uploadZip(folder: string, file: File, _filename?: string): Promise<StoredContent> {
    if (!ZIP_MIME_TYPES.has(file.type)) {
      throw new BadRequestError('Only ZIP files can be uploaded.');
    }
    if (file.size > MAX_ZIP_BYTES) {
      throw new BadRequestError('ZIP files must be 50 MB or smaller.');
    }

    const buffer = await file.arrayBuffer();
    assertSignature(new Uint8Array(buffer), file.type || 'application/zip', 'ZIP archive');
    const path = `${normalizeFolder(folder)}/archives/${crypto.randomUUID()}.zip`;
    await this.write(path, buffer, 'ZIP archive');
    return { path, mimeType: 'application/zip', sizeBytes: file.size };
  }

  /** Raw bytes for the authenticated download proxy (no public static route). */
  async download(path: string): Promise<ArrayBuffer> {
    try {
      const buffer = await readFile(this.absolutePath(path));
      return buffer.buffer.slice(
        buffer.byteOffset,
        buffer.byteOffset + buffer.byteLength,
      ) as ArrayBuffer;
    } catch (error) {
      if (error instanceof BadRequestError) throw error;
      throw new NotFoundError('The requested file is no longer available.');
    }
  }

  async signedUrl(path: string | null | undefined): Promise<string | null> {
    if (!path) return null;
    // Never mint a capability for a path that could escape the storage root.
    try {
      this.absolutePath(path);
    } catch {
      return null;
    }
    const exp = Math.floor(Date.now() / 1000) + SIGNED_URL_SECONDS;
    const token = await sign({ path, exp }, this.secret, 'HS256');
    return `${this.baseUrl}/api/catalog/content/signed?token=${encodeURIComponent(token)}`;
  }

  async verifySignedUrl(token: string): Promise<SignedContent | null> {
    try {
      const payload = await verify(token, this.secret, 'HS256');
      if (typeof payload.path !== 'string') return null;
      if (typeof payload.exp === 'number' && payload.exp * 1000 <= Date.now()) return null;
      // Defence in depth: verify the signed path again before it reaches disk.
      this.absolutePath(payload.path);
      return { path: payload.path, mimeType: mimeForPath(payload.path) };
    } catch {
      return null;
    }
  }

  async remove(path: string | null | undefined): Promise<void> {
    if (!path) return;
    try {
      await rm(this.absolutePath(path), { force: true });
    } catch (error) {
      console.warn(
        '[catalog] could not remove uploaded file:',
        error instanceof Error ? error.message : String(error),
      );
    }
  }
}

/** The API process owns one adapter; keys live under the same root. */
export const contentStorage = new LocalContentStorage();
