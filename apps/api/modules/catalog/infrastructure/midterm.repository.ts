import type { Midterm } from 'app-shared';
import { z } from 'zod';
import { getSupabaseAdmin } from '../../../lib/supabase';
import { failOnDbError } from '../../../lib/supabase-errors';

const STORAGE_KEY = 'midterms';

const StoredMidtermSchema = z.object({
  id: z.uuid(),
  semesterId: z.uuid(),
  code: z.string(),
  name: z.string(),
  position: z.number().int(),
  isActive: z.boolean(),
  subjectIds: z.array(z.uuid()),
  chapterIds: z.array(z.uuid()),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const StoredValueSchema = z.object({ midterms: z.array(StoredMidtermSchema) });

/**
 * Midterm exam periods are stored in app_settings alongside assignments and the
 * blocklist, so they work on the live schema without another SQL migration.
 */
export class MidtermRepository {
  async list(): Promise<Midterm[]> {
    const { data, error } = await getSupabaseAdmin()
      .from('app_settings')
      .select('value')
      .eq('key', STORAGE_KEY)
      .maybeSingle<{ value: unknown }>();
    failOnDbError(error, 'Could not load midterms.');

    const parsed = StoredValueSchema.safeParse(data?.value ?? { midterms: [] });
    if (!parsed.success) {
      console.warn('[catalog] ignoring malformed midterms:', parsed.error.message);
      return [];
    }
    return parsed.data.midterms;
  }

  async save(rows: Midterm[]): Promise<void> {
    const parsed = StoredValueSchema.parse({ midterms: rows });
    const { error } = await getSupabaseAdmin().from('app_settings').upsert(
      {
        key: STORAGE_KEY,
        value: parsed,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'key' },
    );
    failOnDbError(error, 'Could not save midterms.');
  }
}
