import { ConflictError, NotFoundError } from 'app-domain';
import type { ChapterContent, ChapterContentFolder, Id } from 'app-shared';
import { query, queryOne, requireRow } from '../../../../lib/db';
import { CONTENT_COLUMNS, type ContentRow, softRead, toContent } from './catalog-shared';

type Content = ChapterContent & { storagePath: string | null; uploadedBy: string | null };

interface FolderRow {
  id: Id;
  chapter_id: string;
  name: string;
  created_at: Date | string;
}

const FOLDER_COLUMNS = 'id, chapter_id, name, created_at';

function toFolder(row: FolderRow): ChapterContentFolder {
  return {
    id: row.id,
    chapterId: row.chapter_id,
    name: row.name,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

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

export function listFolders(
  chapterId: Id,
  allowedChapterIds?: readonly string[],
): Promise<ChapterContentFolder[]> {
  if (allowedChapterIds && !allowedChapterIds.includes(chapterId)) return Promise.resolve([]);
  return softRead(async () => {
    const rows = await query<FolderRow>(
      `select ${FOLDER_COLUMNS} from public.chapter_content_folders
        where chapter_id = $1
        order by lower(name) asc, id asc`,
      [chapterId],
      'Could not load content folders.',
    );
    return rows.map(toFolder);
  }, 'content folders');
}

export function listFoldersInChapters(
  chapterIds: readonly string[],
): Promise<ChapterContentFolder[]> {
  const ids = [...new Set(chapterIds)];
  if (ids.length === 0) return Promise.resolve([]);
  return softRead(async () => {
    const rows = await query<FolderRow>(
      `select ${FOLDER_COLUMNS} from public.chapter_content_folders
        where chapter_id = any($1::uuid[])
        order by lower(name) asc, id asc`,
      [ids],
      'Could not load content folders.',
    );
    return rows.map(toFolder);
  }, 'content folders');
}

export async function createFolder(input: {
  chapterId: Id;
  name: string;
}): Promise<ChapterContentFolder> {
  const row = await queryOne<FolderRow>(
    `insert into public.chapter_content_folders (chapter_id, name)
     values ($1, $2)
     on conflict do nothing
     returning ${FOLDER_COLUMNS}`,
    [input.chapterId, input.name],
    'Could not create folder.',
  );
  if (!row) {
    throw new ConflictError('A folder with this name already exists in this chapter.');
  }
  return toFolder(row);
}

export async function findFolder(
  id: Id,
  allowedChapterIds?: readonly string[],
): Promise<ChapterContentFolder | null> {
  const ids = allowedChapterIds ? [...new Set(allowedChapterIds)] : null;
  if (ids?.length === 0) return null;
  const params: unknown[] = [id];
  const scope = ids ? ' and chapter_id = any($2::uuid[])' : '';
  if (ids) params.push(ids);
  const row = await queryOne<FolderRow>(
    `select ${FOLDER_COLUMNS} from public.chapter_content_folders where id = $1${scope}`,
    params,
    'Could not load content folder.',
  );
  return row ? toFolder(row) : null;
}

export async function updateFolder(id: Id, name: string): Promise<ChapterContentFolder> {
  const updated = await queryOne<FolderRow>(
    `update public.chapter_content_folders
        set name = $2
      where id = $1
        and not exists (
          select 1
            from public.chapter_content_folders other
           where other.chapter_id = chapter_content_folders.chapter_id
             and other.id <> chapter_content_folders.id
             and lower(other.name) = lower($2)
        )
      returning ${FOLDER_COLUMNS}`,
    [id, name],
    'Could not rename folder.',
  );
  if (updated) return toFolder(updated);
  const existing = await findFolder(id);
  if (!existing) throw new NotFoundError('Content folder not found.');
  throw new ConflictError('A folder with this name already exists in this chapter.');
}

/** Deleting a folder keeps its contents; the FK moves them back to the root. */
export async function deleteFolder(id: Id): Promise<ChapterContentFolder | null> {
  const row = await queryOne<FolderRow>(
    `delete from public.chapter_content_folders where id = $1 returning ${FOLDER_COLUMNS}`,
    [id],
    'Could not delete folder.',
  );
  return row ? toFolder(row) : null;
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
  folderId?: string | null;
  storagePath?: string | null;
  url?: string | null;
  mimeType?: string | null;
  sizeBytes?: number | null;
  uploadedBy?: string | null;
}): Promise<ChapterContent> {
  const row = await queryOne<ContentRow>(
    `insert into public.chapter_contents
       (chapter_id, folder_id, title, kind, storage_path, url, mime_type, size_bytes, uploaded_by)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     returning ${CONTENT_COLUMNS}`,
    [
      input.chapterId,
      input.folderId ?? null,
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

export async function moveContent(id: Id, folderId: string | null): Promise<ChapterContent | null> {
  const row = await queryOne<ContentRow>(
    `update public.chapter_contents
        set folder_id = $2
      where id = $1
      returning ${CONTENT_COLUMNS}`,
    [id, folderId],
    'Could not move chapter content.',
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
