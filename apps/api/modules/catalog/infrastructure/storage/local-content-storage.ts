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
const MAX_ASSIGNMENT_FILE_BYTES = 50 * 1024 * 1024;
const MAX_ZIP_ENTRIES = 200;
const MAX_ZIP_ENTRY_NAME_LENGTH = 512;
const ZIP_MIME_TYPES = new Set([
  'application/zip',
  'application/x-zip',
  'application/x-zip-compressed',
  'application/zip-compressed',
  'application/x-compressed',
  'multipart/x-zip',
  'application/octet-stream',
  '',
]);
const SIGNED_URL_SECONDS = 60 * 60;

const MIME_BY_EXTENSION: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.zip': 'application/zip',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.doc': 'application/msword',
  '.xls': 'application/vnd.ms-excel',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.odt': 'application/vnd.oasis.opendocument.text',
  '.csv': 'text/csv',
  '.txt': 'text/plain',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.rtf': 'application/rtf',
};

const EXTENSION_BY_MIME: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'application/zip': 'zip',
  'application/x-zip-compressed': 'zip',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'application/msword': 'doc',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.ms-powerpoint': 'ppt',
  'application/vnd.oasis.opendocument.text': 'odt',
  'text/csv': 'csv',
  'text/plain': 'txt',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
  'application/rtf': 'rtf',
  'text/rtf': 'rtf',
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
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ZIP_SIGNATURES,
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ZIP_SIGNATURES,
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': ZIP_SIGNATURES,
  'application/vnd.oasis.opendocument.text': ZIP_SIGNATURES,
  'application/msword': [[0xd0, 0xcf, 0x11, 0xe0]], // OLE compound file
  'application/vnd.ms-excel': [[0xd0, 0xcf, 0x11, 0xe0]],
  'application/vnd.ms-powerpoint': [[0xd0, 0xcf, 0x11, 0xe0]],
  'audio/mpeg': [
    [0x49, 0x44, 0x33],
    [0xff, 0xfb],
    [0xff, 0xf3],
    [0xff, 0xf2],
  ], // ID3 / frame sync
  'audio/mp3': [
    [0x49, 0x44, 0x33],
    [0xff, 0xfb],
    [0xff, 0xf3],
    [0xff, 0xf2],
  ],
  'audio/wav': [[0x52, 0x49, 0x46, 0x46]], // RIFF (WAVE marker checked below)
  'audio/x-wav': [[0x52, 0x49, 0x46, 0x46]],
  'video/mp4': [], // ftyp box checked below
  'video/quicktime': [], // ftyp box checked below
  'video/webm': [[0x1a, 0x45, 0xdf, 0xa3]], // EBML
};

/**
 * Safe extensions for file assignments. These hold data, not code. Any
 * extension that can run software (programs, installers, scripts, web pages)
 * is refused even when it hides inside a ZIP file.
 */
interface SafeAssignmentType {
  mimeTypes: ReadonlySet<string>;
  kind: string;
}

const SAFE_ASSIGNMENT_TYPES: Record<string, SafeAssignmentType> = {
  '.pdf': { mimeTypes: new Set(['application/pdf']), kind: 'PDF' },
  '.png': { mimeTypes: new Set(['image/png']), kind: 'PNG image' },
  '.jpg': { mimeTypes: new Set(['image/jpeg']), kind: 'JPEG image' },
  '.jpeg': { mimeTypes: new Set(['image/jpeg']), kind: 'JPEG image' },
  '.webp': { mimeTypes: new Set(['image/webp']), kind: 'WebP image' },
  '.gif': { mimeTypes: new Set(['image/gif']), kind: 'GIF image' },
  '.docx': {
    mimeTypes: new Set(['application/vnd.openxmlformats-officedocument.wordprocessingml.document']),
    kind: 'Word document',
  },
  '.xlsx': {
    mimeTypes: new Set([
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-excel',
      'application/octet-stream',
    ]),
    kind: 'Excel spreadsheet',
  },
  '.pptx': {
    mimeTypes: new Set([
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'application/vnd.ms-powerpoint',
      'application/octet-stream',
    ]),
    kind: 'PowerPoint presentation',
  },
  '.doc': {
    mimeTypes: new Set(['application/msword', 'application/octet-stream']),
    kind: 'Word document',
  },
  '.xls': {
    mimeTypes: new Set(['application/vnd.ms-excel', 'application/octet-stream']),
    kind: 'Excel spreadsheet',
  },
  '.ppt': {
    mimeTypes: new Set(['application/vnd.ms-powerpoint', 'application/octet-stream']),
    kind: 'PowerPoint presentation',
  },
  '.odt': {
    mimeTypes: new Set(['application/vnd.oasis.opendocument.text', 'application/octet-stream']),
    kind: 'OpenDocument text file',
  },
  '.csv': {
    mimeTypes: new Set(['text/csv', 'text/plain', 'application/octet-stream', '']),
    kind: 'CSV file',
  },
  '.txt': { mimeTypes: new Set(['text/plain', 'application/octet-stream', '']), kind: 'text file' },
  '.rtf': {
    mimeTypes: new Set(['application/rtf', 'text/rtf', 'application/octet-stream']),
    kind: 'RTF file',
  },
  '.mp3': {
    mimeTypes: new Set(['audio/mpeg', 'audio/mp3', 'audio/x-mpeg', 'application/octet-stream']),
    kind: 'MP3 audio',
  },
  '.wav': {
    mimeTypes: new Set(['audio/wav', 'audio/x-wav', 'audio/wave', 'application/octet-stream']),
    kind: 'WAV audio',
  },
  '.mp4': { mimeTypes: new Set(['video/mp4', 'application/octet-stream', '']), kind: 'MP4 video' },
  '.mov': {
    mimeTypes: new Set(['video/quicktime', 'application/octet-stream', '']),
    kind: 'MOV video',
  },
  '.webm': {
    mimeTypes: new Set(['video/webm', 'application/octet-stream', '']),
    kind: 'WebM video',
  },
  '.zip': {
    mimeTypes: ZIP_MIME_TYPES,
    kind: 'ZIP',
  },
};

const SAFE_ASSIGNMENT_MESSAGE =
  'This file type is not allowed. Use a safe file such as PDF, Word, Excel, PowerPoint, image, text, CSV, audio, video, or ZIP, up to 50 MB.';

function fileExtension(name: string): string {
  const clean = name.split('/').pop()?.trim() ?? '';
  const dot = clean.lastIndexOf('.');
  return dot > 0 ? clean.slice(dot).toLowerCase() : '';
}

/** OS metadata entries added by archive tools are harmless; ignore them. */
function isZipMetadataEntry(name: string): boolean {
  const normalized = name.replace(/\\/g, '/');
  const base = normalized.split('/').pop() ?? '';
  if (normalized.startsWith('__MACOSX/') || normalized.includes('/__MACOSX/')) return true;
  return base === '.DS_Store' || base === 'Thumbs.db' || base.startsWith('._');
}

/** File names inside a ZIP must also be safe names. */
function assertSafeZipEntryName(name: string): void {
  if (
    !name ||
    name.includes('\0') ||
    name.includes('../') ||
    name.includes('..\\') ||
    name.startsWith('/') ||
    /^[a-zA-Z]:/.test(name)
  ) {
    throw new BadRequestError('This ZIP file contains an unsafe file name.');
  }
  if (name.length > MAX_ZIP_ENTRY_NAME_LENGTH) {
    throw new BadRequestError('This ZIP file contains a file with a very long name.');
  }
  const clean = name.split('/').pop()?.trim() ?? '';
  if (clean.startsWith('.') && !clean.startsWith('._')) {
    throw new BadRequestError(SAFE_ASSIGNMENT_MESSAGE);
  }
  if (!clean.includes('.')) {
    throw new BadRequestError(SAFE_ASSIGNMENT_MESSAGE);
  }
  const dot = clean.lastIndexOf('.');
  const extension = dot > 0 ? clean.slice(dot).toLowerCase() : '';
  if (!SAFE_ASSIGNMENT_TYPES[extension]) {
    throw new BadRequestError(SAFE_ASSIGNMENT_MESSAGE);
  }
}

interface ZipCentralDirectory {
  entryCount: number;
  offset: number;
  size: number;
}

function findEndOfCentralDirectory(view: DataView): ZipCentralDirectory | null {
  const minOffset = Math.max(0, view.byteLength - 65_557);
  for (let offset = view.byteLength - 22; offset >= minOffset; offset -= 1) {
    if (view.getUint32(offset, true) !== 0x06054b50) continue; // EOCD signature
    const entryCount = view.getUint16(offset + 10, true);
    const size = view.getUint32(offset + 12, true);
    const directoryOffset = view.getUint32(offset + 16, true);
    if (entryCount === 0xffff || size === 0xffffffff || directoryOffset === 0xffffffff) {
      return null;
    }
    return { entryCount, offset: directoryOffset, size };
  }
  return null;
}

/** Read entry names from the ZIP central directory. Throws on a broken ZIP. */
function assertSafeZipContents(bytes: Uint8Array): void {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const signature = bytes.length >= 4 ? [bytes[0], bytes[1], bytes[2], bytes[3]] : [];
  const isZip = ZIP_SIGNATURES.some((item) =>
    item.every((byte, index) => signature[index] === byte),
  );
  if (!isZip) throw new BadRequestError('The uploaded file is not a valid ZIP archive.');
  const directory = findEndOfCentralDirectory(view);
  if (!directory || directory.entryCount > MAX_ZIP_ENTRIES) {
    if (directory && directory.entryCount > MAX_ZIP_ENTRIES) {
      throw new BadRequestError('This ZIP file has too many files. Use fewer files.');
    }
    throw new BadRequestError('The uploaded file is not a valid ZIP archive.');
  }
  const directoryEnd = directory.offset + directory.size;
  if (directory.offset < 0 || directoryEnd > bytes.length) {
    throw new BadRequestError('The uploaded file is not a valid ZIP archive.');
  }
  const decoder = new TextDecoder();
  let offset = directory.offset;
  let fileCount = 0;
  let entryCount = 0;
  while (offset + 46 <= directoryEnd) {
    if (view.getUint32(offset, true) !== 0x02014b50) {
      throw new BadRequestError('The uploaded file is not a valid ZIP archive.');
    }
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const nameStart = offset + 46;
    const nameEnd = nameStart + nameLength;
    if (nameEnd > bytes.length) {
      throw new BadRequestError('The uploaded file is not a valid ZIP archive.');
    }
    const name = decoder.decode(bytes.subarray(nameStart, nameEnd)).replace(/\\/g, '/');
    const isFolder = name.endsWith('/');
    entryCount += 1;
    if (entryCount > MAX_ZIP_ENTRIES) {
      throw new BadRequestError('This ZIP file has too many files. Use fewer files.');
    }
    if (!isFolder && !isZipMetadataEntry(name)) {
      assertSafeZipEntryName(name);
      fileCount += 1;
    }
    offset = nameEnd + extraLength + commentLength;
  }
  if (entryCount === 0 || fileCount === 0) {
    throw new BadRequestError('The uploaded file is not a valid ZIP archive.');
  }
}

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
function assertTextBytes(bytes: Uint8Array, kind: string): void {
  if (bytes.length === 0) throw new BadRequestError(`The uploaded file is not a valid ${kind}.`);
  const hasNull = bytes.some((byte) => byte === 0);
  if (hasNull) throw new BadRequestError(`The uploaded file is not a valid ${kind}.`);
}

function assertSignature(bytes: Uint8Array, mimeType: string, kind: string): void {
  if (mimeType === 'text/plain' || mimeType === 'text/csv') {
    assertTextBytes(bytes, kind);
    return;
  }
  const signatures = SIGNATURES[mimeType] ?? ZIP_SIGNATURES;
  const marker = (start: number, length: number) =>
    String.fromCharCode(...bytes.subarray(start, start + length));
  let matches = signatures.some((signature) => startsWith(bytes, signature));
  if (mimeType === 'video/mp4' || mimeType === 'video/quicktime') {
    matches = marker(4, 4) === 'ftyp';
  }
  if (mimeType === 'audio/wav' || mimeType === 'audio/x-wav') {
    matches = matches && marker(8, 4) === 'WAVE';
  }
  if (mimeType === 'image/webp') {
    matches = matches && marker(8, 4) === 'WEBP';
  }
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

  /**
   * One safe file for a file assignment. The file name, the declared type and
   * the real bytes must all agree before anything is stored. Programs,
   * installers, scripts and web pages are refused, also inside ZIP files.
   * The stored name is generated here; the client name is never used as a path.
   */
  async uploadAssignmentFile(folder: string, file: File): Promise<StoredContent> {
    if (file.size === 0) throw new BadRequestError('Choose a file to upload.');
    if (file.size > MAX_ASSIGNMENT_FILE_BYTES) {
      throw new BadRequestError('Files must be 50 MB or smaller.');
    }
    const safe = SAFE_ASSIGNMENT_TYPES[fileExtension(file.name)];
    if (!safe) throw new BadRequestError(SAFE_ASSIGNMENT_MESSAGE);
    const [declaredMediaType = ''] = (file.type || '').split(';');
    const declaredType = declaredMediaType.trim().toLowerCase();
    const isGenericZipType = fileExtension(file.name) === '.zip' && declaredType.includes('zip');
    if (declaredType && !safe.mimeTypes.has(declaredType) && !isGenericZipType) {
      throw new BadRequestError(SAFE_ASSIGNMENT_MESSAGE);
    }
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const extension = fileExtension(file.name);
    const mimeType = MIME_BY_EXTENSION[extension] ?? declaredType;
    assertSignature(bytes, mimeType, safe.kind);
    if (extension === '.zip') assertSafeZipContents(bytes);
    const storedExtension = EXTENSION_BY_MIME[mimeType] ?? extension.slice(1);
    const path = `${normalizeFolder(folder)}/files/${crypto.randomUUID()}.${storedExtension}`;
    await this.write(path, buffer, safe.kind);
    return { path, mimeType, sizeBytes: file.size };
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
