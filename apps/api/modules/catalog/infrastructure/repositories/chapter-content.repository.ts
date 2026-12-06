import type { ChapterContent } from 'app-shared';
import { query, queryOne } from '../../../../lib/db';
import { CONTENT_COLUMNS, type ContentRow, softRead, toContent } from './catalog-shared';

type Content = ChapterContent & { storagePath: string | null; uploadedBy: string | null };

export function listContents(
  chapterId: string,
  allowedChapterIds?: readonly string[],
): Promise<Content[]> {
  if (allowedChapterIds && !allowedChapterIds.includes(chapterId)) return Promise.resolve([]);
  return softRead(async () => {
    const rows = await query<ContentRow>(
      `select ${CONTENT_COLUMNS} from public.chapter_contents
        where chapter_id = $1
        order by created_at desc`,
      [chapterId],
      'Could not load chapter content.',
    );
    return rows.map(toContent);
  }, 'chapter contents');
}

/** Bulk variant used by the subject tree; no single-chapter allow check applies. */
export function listContentsInChapters(chapterIds: readonly string[]): Promise<Content[]> {
  const ids = [...new Set(chapterIds)];
  if (ids.length === 0) return Promise.resolve([]);
  return softRead(async () => {
    const rows = await query<ContentRow>(
      `select ${CONTENT_COLUMNS} from public.chapter_contents
        where chapter_id = any($1::uuid[])
        order by created_at desc`,
      [ids],
      'Could not load chapter content.',
    );
    return rows.map(toContent);
  }, 'chapter contents');
}

export async function createContent(input: {
  chapterId: string;
  title: string;
  kind: ChapterContent['kind'];
  storagePath?: string | null;
  url?: string | null;
  mimeType?: string | null;
  sizeBytes?: number | null;
  uploadedBy?: string | null;
}): Promise<ChapterContent> {
  const row = await queryOne<ContentRow>(
    `insert into public.chapter_contents
       (chapter_id, title, kind, storage_path, url, mime_type, size_bytes, uploaded_by)
     values ($1, $2, $3, $4, $5, $6, $7, $8)
     returning ${CONTENT_COLUMNS}`,
    [
      input.chapterId,
      input.title,
      // The DB check only allows pdf|link|note: images are stored as links
      // and ZIPs as pdfs, with mime_type marking them for re-mapping.
      input.kind === 'image' ? 'link' : input.kind === 'zip' ? 'pdf' : input.kind,
      input.storagePath ?? null,
      input.url ?? null,
      input.mimeType ?? null,
      input.sizeBytes ?? null,
      input.uploadedBy ?? null,
    ],
    'Could not save chapter content.',
  );
  return toContent(row!);
}

/**
 * `allowedChapterIds` is supplied only for student reads. Restricting the
 * query itself means an out-of-scope id is indistinguishable from a missing
 * one, even before the service checks the row.
 */
export async function findContent(
  id: string,
  allowedChapterIds?: readonly string[],
): Promise<Content | null> {
  const ids = allowedChapterIds ? [...new Set(allowedChapterIds)] : null;
  if (ids?.length === 0) return null;
  const params: unknown[] = [id];
  const scope = ids ? ' and chapter_id = any($2::uuid[])' : '';
  if (ids) params.push(ids);
  const row = await queryOne<ContentRow>(
    `select ${CONTENT_COLUMNS} from public.chapter_contents where id = $1${scope}`,
    params,
    'Could not load chapter content.',
  );
  return row ? toContent(row) : null;
}

export async function deleteContent(id: string): Promise<string | null> {
  const row = await queryOne<{ storage_path: string | null }>(
    'delete from public.chapter_contents where id = $1 returning storage_path',
    [id],
    'Could not delete chapter content.',
  );
  return row?.storage_path ?? null;
}
