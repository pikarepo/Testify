import type { ChapterContent, Id } from 'app-shared';
import { query, queryOne, requireRow } from '../../../../lib/db';
import { CONTENT_COLUMNS, type ContentRow, softRead, toContent } from './catalog-shared';

type Content = ChapterContent & { storagePath: string | null; uploadedBy: string | null };

export function listContents(
  chapterId: Id,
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

/** The DB check allows pdf|link|note only; images and ZIPs ride on those kinds. */
function toStoredContentKind(kind: ChapterContent['kind']): 'pdf' | 'link' | 'note' {
  if (kind === 'image') return 'link';
  if (kind === 'zip') return 'pdf';
  return kind;
}

export async function createContent(input: {
  chapterId: Id;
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
      // mime_type marks images and ZIPs for re-mapping on read.
      toStoredContentKind(input.kind),
      input.storagePath ?? null,
      input.url ?? null,
      input.mimeType ?? null,
      input.sizeBytes ?? null,
      input.uploadedBy ?? null,
    ],
    'Could not save chapter content.',
  );
  return toContent(requireRow(row, 'Could not save chapter content.'));
}

/**
 * `allowedChapterIds` is supplied only for student reads. Restricting the
 * query itself means an out-of-scope id is indistinguishable from a missing
 * one, even before the service checks the row.
 */
export async function findContent(
  id: Id,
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

export async function deleteContent(id: Id): Promise<string | null> {
  const row = await queryOne<{ storage_path: string | null }>(
    'delete from public.chapter_contents where id = $1 returning storage_path',
    [id],
    'Could not delete chapter content.',
  );
  return row?.storage_path ?? null;
}
