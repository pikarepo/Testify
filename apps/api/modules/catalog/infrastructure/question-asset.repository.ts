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
  if (!path || !mimeType || sizeBytes === null) return undefined;
  return { path, title: title ?? '', mimeType, sizeBytes };
}

function toAssetSet(row: AssetRow): QuestionAssetSet {
  return {
    ...(toAsset(
      row.image_path,
      row.image_title,
      row.image_mime_type,
      row.image_size_bytes,
    )
      ? {
          image: toAsset(
            row.image_path,
            row.image_title,
            row.image_mime_type,
            row.image_size_bytes,
          ),
        }
      : {}),
    ...(toAsset(row.pdf_path, row.pdf_title, row.pdf_mime_type, row.pdf_size_bytes)
      ? {
          pdf: toAsset(row.pdf_path, row.pdf_title, row.pdf_mime_type, row.pdf_size_bytes),
        }
      : {}),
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

/** Question media lives in public.question_assets with cascading ownership. */
export class QuestionAssetRepository {
  async list(): Promise<Record<string, QuestionAssetSet>> {
    const { data, error } = await getSupabaseAdmin()
      .from('question_assets')
      .select(COLUMNS)
      .returns<AssetRow[]>();
    failOnDbError(error, 'Could not load question attachments.');
    const result: Record<string, QuestionAssetSet> = {};
    for (const row of data ?? []) {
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

  /** Synchronises a full asset map, e.g. after deleting several questions. */
  async saveAll(assets: Record<string, QuestionAssetSet>): Promise<void> {
    const entries = Object.entries(assets).filter(([, value]) => hasAssets(value));
    if (entries.length === 0) {
      const { error } = await getSupabaseAdmin()
        .from('question_assets')
        .delete()
        .not('question_id', 'is', 'null');
      failOnDbError(error, 'Could not clear question attachments.');
      return;
    }

    const { error: upsertError } = await getSupabaseAdmin()
      .from('question_assets')
      .upsert(entries.map(([questionId, value]) => toRow(questionId, value)), {
        onConflict: 'question_id',
      });
    failOnDbError(upsertError, 'Could not save question attachments.');

    const ids = entries.map(([questionId]) => questionId);
    // PostgREST expects the `in` value list as a parenthesised string.
    const { error: pruneError } = await getSupabaseAdmin()
      .from('question_assets')
      .delete()
      .not('question_id', 'in', `(${ids.join(',')})`);
    failOnDbError(pruneError, 'Could not prune question attachments.');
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
