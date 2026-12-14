import type { CatalogChapter, Id } from 'app-shared';
import { execute, query, queryOne, requireRow } from '../../../../lib/db';
import { MAX_LIST_ROWS } from '../../../../lib/pagination';
import { type ChapterRow, softRead, toChapter } from './catalog-shared';

const CHAPTER_SELECT = 'id, subject_id, title, description, position, weight_percent';

/** Bounded read shared by every chapter list, ordered like the old repository. */
async function loadChapters(
  where: string,
  params: unknown[],
  limit: number,
  offset: number,
): Promise<CatalogChapter[]> {
  const rows = await query<ChapterRow>(
    `select ${CHAPTER_SELECT} from public.chapters ${where}
      order by position asc, id asc
      limit $${params.length + 1} offset $${params.length + 2}`,
    [...params, Math.min(limit, MAX_LIST_ROWS), offset],
    'Could not load chapters.',
  );
  return rows.map(toChapter);
}

export function listChapters(subjectId: Id, limit = 1_000, offset = 0): Promise<CatalogChapter[]> {
  return softRead(
    () => loadChapters('where subject_id = $1', [subjectId], limit, offset),
    'chapters',
  );
}

/** Student reads: chapters limited to server-derived subject ids. */
export function listChaptersInSubjects(
  subjectIds: readonly string[],
  limit = 1_000,
  offset = 0,
): Promise<CatalogChapter[]> {
  const ids = [...new Set(subjectIds)];
  if (ids.length === 0) return Promise.resolve([]);
  return softRead(
    () => loadChapters('where subject_id = any($1::uuid[])', [ids], limit, offset),
    'chapters',
  );
}

export function listAllChapters(limit = 1_000, offset = 0): Promise<CatalogChapter[]> {
  return softRead(() => loadChapters('', [], limit, offset), 'chapters');
}

export async function findChapter(chapterId: Id): Promise<CatalogChapter | null> {
  const row = await queryOne<ChapterRow>(
    `select ${CHAPTER_SELECT} from public.chapters where id = $1`,
    [chapterId],
    'Could not load the chapter.',
  );
  return row ? toChapter(row) : null;
}

/** Chapters for many ids in one round trip (write-scope validation). */
export async function findChaptersByIds(chapterIds: readonly string[]): Promise<CatalogChapter[]> {
  const ids = [...new Set(chapterIds)];
  if (ids.length === 0) return [];
  const rows = await query<ChapterRow>(
    `select ${CHAPTER_SELECT} from public.chapters where id = any($1::uuid[])`,
    [ids],
    'Could not load the chapters.',
  );
  return rows.map(toChapter);
}

export async function createChapter(input: {
  subjectId: Id;
  title: string;
  description: string;
  position: number;
  weightPercent: number;
}): Promise<CatalogChapter> {
  const row = await queryOne<ChapterRow>(
    `insert into public.chapters (subject_id, title, description, position, weight_percent)
     values ($1, $2, $3, $4, $5)
     returning ${CHAPTER_SELECT}`,
    [input.subjectId, input.title, input.description, input.position, input.weightPercent],
    'Could not create the chapter.',
  );
  return toChapter(requireRow(row, 'Could not create the chapter.'));
}

/** The only columns `updateChapter` may write. No other identifier compiles. */
type ChapterColumn = 'title' | 'description' | 'position' | 'weight_percent';

export async function updateChapter(
  id: Id,
  input: Partial<{ title: string; description: string; position: number; weightPercent: number }>,
): Promise<CatalogChapter> {
  const columns: string[] = [];
  const values: unknown[] = [];
  const set = (column: ChapterColumn, value: unknown) => {
    values.push(value);
    columns.push(`${column} = $${values.length}`);
  };
  if (input.title !== undefined) set('title', input.title);
  if (input.description !== undefined) set('description', input.description);
  if (input.position !== undefined) set('position', input.position);
  if (input.weightPercent !== undefined) set('weight_percent', input.weightPercent);
  if (columns.length === 0) {
    const existing = await queryOne<ChapterRow>(
      `select ${CHAPTER_SELECT} from public.chapters where id = $1`,
      [id],
      'Could not update the chapter.',
    );
    return toChapter(requireRow(existing, 'Could not update the chapter.'));
  }
  values.push(id);
  const row = await queryOne<ChapterRow>(
    `update public.chapters set ${columns.join(', ')}
     where id = $${values.length}
     returning ${CHAPTER_SELECT}`,
    values,
    'Could not update the chapter.',
  );
  return toChapter(requireRow(row, 'Could not update the chapter.'));
}

export async function deleteChapter(id: Id): Promise<void> {
  await execute('delete from public.chapters where id = $1', [id], 'Could not delete the chapter.');
}
