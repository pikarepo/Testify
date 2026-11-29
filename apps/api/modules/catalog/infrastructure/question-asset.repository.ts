import { z } from 'zod';
import { getSupabaseAdmin } from '../../../lib/supabase';
import { failOnDbError } from '../../../lib/supabase-errors';

const STORAGE_KEY = 'question_assets';

const StoredAssetSchema = z.object({
  path: z.string().min(1),
  title: z.string(),
  mimeType: z.string(),
  sizeBytes: z.number().int().nonnegative(),
});

const AssetSetSchema = z.object({
  image: StoredAssetSchema.optional(),
  pdf: StoredAssetSchema.optional(),
});

const StoredValueSchema = z.record(z.string(), AssetSetSchema);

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

/** Question media is kept in app_settings so the live schema does not need a migration. */
export class QuestionAssetRepository {
  async list(): Promise<Record<string, QuestionAssetSet>> {
    const { data, error } = await getSupabaseAdmin()
      .from('app_settings')
      .select('value')
      .eq('key', STORAGE_KEY)
      .maybeSingle<{ value: unknown }>();
    failOnDbError(error, 'Could not load question attachments.');

    const parsed = StoredValueSchema.safeParse(data?.value ?? {});
    if (!parsed.success) {
      console.warn('[catalog] ignoring malformed question attachments:', parsed.error.message);
      return {};
    }
    return parsed.data;
  }

  async get(questionId: string): Promise<QuestionAssetSet> {
    return (await this.list())[questionId] ?? {};
  }

  async save(questionId: string, assets: QuestionAssetSet): Promise<void> {
    const all = await this.list();
    all[questionId] = assets;
    await this.write(all);
  }

  /** Writes an already-mutated map without re-reading it (bulk operations). */
  async saveAll(assets: Record<string, QuestionAssetSet>): Promise<void> {
    await this.write(assets);
  }

  async remove(questionId: string): Promise<QuestionAssetSet | undefined> {
    const all = await this.list();
    const existing = all[questionId];
    if (!existing) return undefined;
    delete all[questionId];
    await this.write(all);
    return existing;
  }

  private async write(assets: Record<string, QuestionAssetSet>): Promise<void> {
    const { error } = await getSupabaseAdmin().from('app_settings').upsert(
      {
        key: STORAGE_KEY,
        value: assets,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'key' },
    );
    failOnDbError(error, 'Could not save question attachments.');
  }
}
