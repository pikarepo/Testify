import { fetchAllPages } from '../../../lib/pagination';
import { getSupabaseAdmin } from '../../../lib/supabase';
import { failOnDbError } from '../../../lib/supabase-errors';

const COLUMNS = [
  'question_id',
  'image_path',
  'image_title',
  'image_mime_type',
  'image_size_bytes',
  'pdf_path',
  'pdf_title',
  'pdf_mime_type',
  'pdf_size_bytes',
].join(', ');

interface AssetRow {
  question_id: string;
  image_path: string | null;
  image_title: string | null;
  image_mime_type: string | null;
  image_size_bytes: number | null;
  pdf_path: string | null;
  pdf_title: string | null;
  pdf_mime_type: string | null;
  pdf_size_bytes: number | null;
}

export interface StoredQuestionAsset {
  path: string;
  title: string;
  mimeType: string;
  sizeBytes: number;
}

export interface QuestionAssetSet {
  image?: StoredQuestionAsset;
  pdf?: StoredQuestionAsset;
}

function toAsset(
  path: string | null,
  title: string | null,
  mimeType: string | null,
  sizeBytes: number | null,
): StoredQuestionAsset | undefined {
  // Legacy imports may have a path but no metadata. The path is what keeps an
  // attachment alive; default the rest so the row is never hidden or pruned.
  if (!path) return undefined;
  return {
    path,
    title: title ?? '',
    mimeType: mimeType ?? 'application/octet-stream',
    sizeBytes: sizeBytes ?? 0,
  };
}

function toAssetSet(row: AssetRow): QuestionAssetSet {
  const image = toAsset(row.image_path, row.image_title, row.image_mime_type, row.image_size_bytes);
  const pdf = toAsset(row.pdf_path, row.pdf_title, row.pdf_mime_type, row.pdf_size_bytes);
  return {
    ...(image ? { image } : {}),
    ...(pdf ? { pdf } : {}),
  };
}

function toRow(questionId: string, assets: QuestionAssetSet): Record<string, unknown> {
  return {
    question_id: questionId,
    image_path: assets.image?.path ?? null,
    image_title: assets.image?.title ?? '',
    image_mime_type: assets.image?.mimeType ?? null,
    image_size_bytes: assets.image?.sizeBytes ?? null,
    pdf_path: assets.pdf?.path ?? null,
    pdf_title: assets.pdf?.title ?? '',
    pdf_mime_type: assets.pdf?.mimeType ?? null,
    pdf_size_bytes: assets.pdf?.sizeBytes ?? null,
    updated_at: new Date().toISOString(),
  };
}

function hasAssets(assets: QuestionAssetSet): boolean {
  return Boolean(assets.image || assets.pdf);
}

function chunks<T>(values: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < values.length; i += size) result.push(values.slice(i, i + size));
  return result;
}

/** Question media lives in public.question_assets with cascading ownership. */
export class QuestionAssetRepository {
  /** PostgREST silently caps one response at 1000 rows, so page the full set. */
  async list(): Promise<Record<string, QuestionAssetSet>> {
    const rows = await fetchAllPages<AssetRow>(async (offset, limit) => {
      const { data, error } = await getSupabaseAdmin()
        .from('question_assets')
        .select(COLUMNS)
        .order('question_id', { ascending: true })
        .range(offset, offset + limit - 1)
        .returns<AssetRow[]>();
      failOnDbError(error, 'Could not load question attachments.');
      return data ?? [];
    });
    const result: Record<string, QuestionAssetSet> = {};
    for (const row of rows) {
      const assets = toAssetSet(row);
      if (hasAssets(assets)) result[row.question_id] = assets;
    }
    return result;
  }

  async get(questionId: string): Promise<QuestionAssetSet> {
    const { data, error } = await getSupabaseAdmin()
      .from('question_assets')
      .select(COLUMNS)
      .eq('question_id', questionId)
      .maybeSingle<AssetRow>();
    failOnDbError(error, 'Could not load question attachments.');
    return data ? toAssetSet(data) : {};
  }

  /**
   * Strict (non-swallowing) question-id lookup for destructive flows. The
   * catalog repository degrades read errors to [], which would make cleanup
   * look like a no-op while the cascading delete still removes live rows.
   */
  async findQuestionIds(scope: {
    subjectId?: string;
    chapterId?: string;
    topicId?: string;
  }): Promise<string[]> {
    const rows = await fetchAllPages<{ id: string }>(async (offset, limit) => {
      let query = getSupabaseAdmin().from('questions').select('id');
      if (scope.subjectId) query = query.eq('subject_id', scope.subjectId);
      if (scope.chapterId) query = query.eq('chapter_id', scope.chapterId);
      if (scope.topicId) query = query.eq('topic_id', scope.topicId);
      const { data, error } = await query
        .order('id', { ascending: true })
        .range(offset, offset + limit - 1)
        .returns<Array<{ id: string }>>();
      failOnDbError(error, 'Could not load questions for attachment cleanup.');
      return data ?? [];
    });
    return rows.map((row) => row.id);
  }

  /** Read-only attachment discovery for a set of question IDs. */
  async listForQuestions(
    questionIds: string[],
  ): Promise<Array<{ questionId: string; assets: QuestionAssetSet }>> {
    const result: Array<{ questionId: string; assets: QuestionAssetSet }> = [];
    for (const chunk of chunks([...new Set(questionIds)], 500)) {
      const rows = await fetchAllPages<AssetRow>(async (offset, limit) => {
        const { data, error } = await getSupabaseAdmin()
          .from('question_assets')
          .select(COLUMNS)
          .in('question_id', chunk)
          .order('question_id', { ascending: true })
          .range(offset, offset + limit - 1)
          .returns<AssetRow[]>();
        failOnDbError(error, 'Could not load question attachments.');
        return data ?? [];
      });
      for (const row of rows) {
        const assets = toAssetSet(row);
        if (hasAssets(assets)) result.push({ questionId: row.question_id, assets });
      }
    }
    return result;
  }

  /** Storage paths that would become orphaned if these questions were removed. */
  async collectPathsForScope(scope: {
    subjectId?: string;
    chapterId?: string;
    topicId?: string;
  }): Promise<string[]> {
    const entries = await this.listForQuestions(await this.findQuestionIds(scope));
    return entries.flatMap(({ assets }) =>
      [assets.image?.path, assets.pdf?.path].filter((path): path is string => Boolean(path)),
    );
  }

  /** Remove attachment rows only for the supplied question IDs. */
  async removeMany(
    questionIds: string[],
  ): Promise<Array<{ questionId: string; assets: QuestionAssetSet }>> {
    const ids = [...new Set(questionIds)];
    if (ids.length === 0) return [];
    const removed = await this.listForQuestions(ids);
    for (const chunk of chunks(ids, 500)) {
      const { error } = await getSupabaseAdmin()
        .from('question_assets')
        .delete()
        .in('question_id', chunk);
      failOnDbError(error, 'Could not remove question attachments.');
    }
    return removed;
  }

  async save(questionId: string, assets: QuestionAssetSet): Promise<void> {
    if (!hasAssets(assets)) {
      const { error } = await getSupabaseAdmin()
        .from('question_assets')
        .delete()
        .eq('question_id', questionId);
      failOnDbError(error, 'Could not clear question attachments.');
      return;
    }
    const { error } = await getSupabaseAdmin()
      .from('question_assets')
      .upsert(toRow(questionId, assets), { onConflict: 'question_id' });
    failOnDbError(error, 'Could not save question attachments.');
  }

  /**
   * Upserts a map of assets. No global prune: a truncated map must never be
   * able to delete live attachments. Row removal is scoped to explicit question
   * IDs via remove()/removeMany() (and cascades when questions are deleted).
   */
  async saveAll(assets: Record<string, QuestionAssetSet>): Promise<void> {
    const entries = Object.entries(assets).filter(([, value]) => hasAssets(value));
    if (entries.length === 0) return;

    const { error: upsertError } = await getSupabaseAdmin()
      .from('question_assets')
      .upsert(entries.map(([questionId, value]) => toRow(questionId, value)), {
        onConflict: 'question_id',
      });
    failOnDbError(upsertError, 'Could not save question attachments.');
  }

  async remove(questionId: string): Promise<QuestionAssetSet | undefined> {
    const existing = await this.get(questionId);
    if (!hasAssets(existing)) return undefined;
    const { error } = await getSupabaseAdmin()
      .from('question_assets')
      .delete()
      .eq('question_id', questionId);
    failOnDbError(error, 'Could not remove question attachments.');
    return existing;
  }
}
