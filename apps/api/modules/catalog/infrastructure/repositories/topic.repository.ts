import type { CatalogTopic, Id } from 'app-shared';
import { execute, query, queryOne, requireRow } from '../../../../lib/db';
import { MAX_LIST_ROWS } from '../../../../lib/pagination';
import { softRead, type TopicRow, toTopic } from './catalog-shared';
import { listChapters } from './chapter.repository';

const TOPIC_SELECT = 'id, chapter_id, title, description, position, weight_percent';

async function loadTopics(
  where: string,
  params: unknown[],
  limit: number,
  offset: number,
): Promise<CatalogTopic[]> {
  const rows = await query<TopicRow>(
    `select ${TOPIC_SELECT} from public.topics ${where}
      order by position asc, id asc
      limit $${params.length + 1} offset $${params.length + 2}`,
    [...params, Math.min(limit, MAX_LIST_ROWS), offset],
    'Could not load topics.',
  );
  return rows.map(toTopic);
}

export function listTopics(
  chapterId?: Id,
  subjectId?: Id,
  limit = 1_000,
  offset = 0,
): Promise<CatalogTopic[]> {
  return softRead(async () => {
    // The subject scope must include chapters past the default window,
    // otherwise their topics would be dropped entirely.
    const subjectChapterIds =
      subjectId && !chapterId
        ? (await listChapters(subjectId, MAX_LIST_ROWS)).map((chapter) => chapter.id)
        : null;
    if (subjectChapterIds?.length === 0) return [];

    if (chapterId) return loadTopics('where chapter_id = $1', [chapterId], limit, offset);
    if (subjectChapterIds) {
      return loadTopics('where chapter_id = any($1::uuid[])', [subjectChapterIds], limit, offset);
    }
    return loadTopics('', [], limit, offset);
  }, 'topics');
}

/** Student reads: topics limited to server-derived chapter ids. */
export function listTopicsInChapters(
  chapterIds: readonly string[],
  limit = 1_000,
  offset = 0,
): Promise<CatalogTopic[]> {
  const ids = [...new Set(chapterIds)];
  if (ids.length === 0) return Promise.resolve([]);
  return softRead(
    () => loadTopics('where chapter_id = any($1::uuid[])', [ids], limit, offset),
    'topics',
  );
}

/** Topic ids paired with their subject id, for progress reads in one query. */
export async function listTopicSubjects(
  subjectIds?: readonly string[],
): Promise<Array<{ id: Id; subjectId: Id }>> {
  const scope = subjectIds ? [...new Set(subjectIds)] : null;
  if (scope?.length === 0) return [];
  const filter = scope ? 'where c.subject_id = any($1::uuid[])' : '';
  const params = scope ? [scope] : [];
  const rows = await query<{ id: Id; subject_id: string }>(
    `select t.id, c.subject_id
       from public.topics t
       join public.chapters c on c.id = t.chapter_id
       ${filter}
      order by c.subject_id asc, t.position asc, t.id asc`,
    params,
    'Could not load topic summaries.',
  );
  return rows.map((row) => ({ id: row.id, subjectId: row.subject_id }));
}

export async function createTopic(input: {
  chapterId: Id;
  title: string;
  description: string;
  position: number;
  weightPercent: number;
}): Promise<CatalogTopic> {
  const row = await queryOne<TopicRow>(
    `insert into public.topics (chapter_id, title, description, position, weight_percent)
     values ($1, $2, $3, $4, $5)
     returning ${TOPIC_SELECT}`,
    [input.chapterId, input.title, input.description, input.position, input.weightPercent],
    'Could not create the topic.',
  );
  return toTopic(requireRow(row, 'Could not create the topic.'));
}

/** The only columns `updateTopic` may write. No other identifier compiles. */
type TopicColumn = 'title' | 'description' | 'position' | 'weight_percent';

export async function updateTopic(
  id: Id,
  input: Partial<{ title: string; description: string; position: number; weightPercent: number }>,
): Promise<CatalogTopic> {
  const columns: string[] = [];
  const values: unknown[] = [];
  const set = (column: TopicColumn, value: unknown) => {
    values.push(value);
    columns.push(`${column} = $${values.length}`);
  };
  if (input.title !== undefined) set('title', input.title);
  if (input.description !== undefined) set('description', input.description);
  if (input.position !== undefined) set('position', input.position);
  if (input.weightPercent !== undefined) set('weight_percent', input.weightPercent);
  if (columns.length === 0) {
    const existing = await queryOne<TopicRow>(
      `select ${TOPIC_SELECT} from public.topics where id = $1`,
      [id],
      'Could not update the topic.',
    );
    return toTopic(requireRow(existing, 'Could not update the topic.'));
  }
  values.push(id);
  const row = await queryOne<TopicRow>(
    `update public.topics set ${columns.join(', ')}
     where id = $${values.length}
     returning ${TOPIC_SELECT}`,
    values,
    'Could not update the topic.',
  );
  return toTopic(requireRow(row, 'Could not update the topic.'));
}

export async function deleteTopic(id: Id): Promise<void> {
  await execute('delete from public.topics where id = $1', [id], 'Could not delete the topic.');
}
