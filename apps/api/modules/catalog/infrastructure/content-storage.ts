import { BadRequestError, NotFoundError } from 'app-domain';
import { getSupabaseAdmin } from '../../../lib/supabase';

export const CONTENT_BUCKET = 'chapter-content';
const MAX_PDF_BYTES = 15 * 1024 * 1024;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_ZIP_BYTES = 50 * 1024 * 1024;
const ZIP_MIME_TYPES = new Set(['application/zip', 'application/x-zip-compressed', '']);

export interface StoredContent {
  path: string;
  mimeType: string;
  sizeBytes: number;
}

function extensionFor(file: File, fallback: string): string {
  const fromName = file.name.includes('.') ? file.name.split('.').pop() : '';
  return fromName && /^[a-z0-9]{1,8}$/i.test(fromName)
    ? fromName.toLowerCase()
    : fallback;
}

function normalizeFolder(folder: string): string {
  return folder.replace(/^\/+|\/+$/g, '') || 'misc';
}

/** Storage internals are logged for operators, never returned to clients. */
function uploadFailure(kind: string, path: string, error: { message?: string }): BadRequestError {
  console.warn(`[catalog] ${kind} upload failed for ${path}:`, error.message);
  return new BadRequestError(`Could not upload the ${kind}. Please try again.`);
}

/** All uploads live in the private Supabase bucket; browsers get signed URLs. */
export class ContentStorage {
  async uploadPdf(folder: string, file: File): Promise<StoredContent> {
    if (file.type && file.type !== 'application/pdf') {
      throw new BadRequestError('Only PDF files can be uploaded.');
    }
    if (file.size > MAX_PDF_BYTES) {
      throw new BadRequestError('PDF files must be 15 MB or smaller.');
    }

    const path = `${normalizeFolder(folder)}/pdf/${crypto.randomUUID()}.${extensionFor(file, 'pdf')}`;
    const { error } = await getSupabaseAdmin()
      .storage.from(CONTENT_BUCKET)
      .upload(path, await file.arrayBuffer(), {
        contentType: 'application/pdf',
        upsert: false,
      });
    if (error) throw uploadFailure('PDF', path, error);

    return { path, mimeType: 'application/pdf', sizeBytes: file.size };
  }

  async uploadImage(folder: string, file: File): Promise<StoredContent> {
    if (!file.type.startsWith('image/')) {
      throw new BadRequestError('Choose an image file (PNG, JPEG, WebP or GIF).');
    }
    if (file.size > MAX_IMAGE_BYTES) {
      throw new BadRequestError('Images must be 10 MB or smaller.');
    }

    const mimeType = file.type;
    const extension = extensionFor(file, mimeType.split('/')[1] ?? 'png');
    const path = `${normalizeFolder(folder)}/images/${crypto.randomUUID()}.${extension}`;
    const { error } = await getSupabaseAdmin()
      .storage.from(CONTENT_BUCKET)
      .upload(path, await file.arrayBuffer(), {
        contentType: mimeType,
        upsert: false,
      });
    if (error) throw uploadFailure('image', path, error);

    return { path, mimeType, sizeBytes: file.size };
  }

  /** Archives keep the same private bucket as PDFs, under `archives/`. */
  async uploadZip(folder: string, file: File, _filename?: string): Promise<StoredContent> {
    if (!ZIP_MIME_TYPES.has(file.type)) {
      throw new BadRequestError('Only ZIP files can be uploaded.');
    }
    if (file.size > MAX_ZIP_BYTES) {
      throw new BadRequestError('ZIP files must be 50 MB or smaller.');
    }

    const path = `${normalizeFolder(folder)}/archives/${crypto.randomUUID()}.zip`;
    const { error } = await getSupabaseAdmin()
      .storage.from(CONTENT_BUCKET)
      .upload(path, await file.arrayBuffer(), {
        contentType: 'application/zip',
        upsert: false,
      });
    if (error) throw uploadFailure('ZIP archive', path, error);

    return { path, mimeType: 'application/zip', sizeBytes: file.size };
  }

  /** Raw bytes for the authenticated download proxy (no public signed URL). */
  async download(path: string): Promise<ArrayBuffer> {
    const { data, error } = await getSupabaseAdmin()
      .storage.from(CONTENT_BUCKET)
      .download(path);
    if (error || !data) {
      throw new NotFoundError('The requested file is no longer available.');
    }
    return data.arrayBuffer();
  }

  async signedUrl(path: string | null | undefined): Promise<string | null> {
    if (!path) return null;
    const { data, error } = await getSupabaseAdmin()
      .storage.from(CONTENT_BUCKET)
      .createSignedUrl(path, 60 * 60);
    return error ? null : (data?.signedUrl ?? null);
  }

  async remove(path: string | null | undefined): Promise<void> {
    if (!path) return;
    const { error } = await getSupabaseAdmin().storage.from(CONTENT_BUCKET).remove([path]);
    if (error) console.warn('[catalog] could not remove uploaded file:', error.message);
  }
}

export const contentStorage = new ContentStorage();
