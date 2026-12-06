import type { Midterm } from 'app-shared';
import { getSupabaseAdmin } from '../../../lib/supabase';
import { failOnDbError } from '../../../lib/supabase-errors';

interface MidtermRow {
  id: string;
  semester_id: string;
  code: string;
  name: string;
  position: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  midterm_subjects?: Array<{ subject_id: string }>;
  midterm_chapters?: Array<{ chapter_id: string }>;
}

const COLUMNS =
  'id, semester_id, code, name, position, is_active, created_at, updated_at, midterm_subjects(subject_id), midterm_chapters(chapter_id)';

type MidtermInput = Omit<Midterm, 'id' | 'createdAt' | 'updatedAt'>;

function toMidterm(row: MidtermRow): Midterm {
  return {
    id: row.id,
    semesterId: row.semester_id,
    code: row.code,
    name: row.name,
    position: row.position,
    isActive: row.is_active,
    subjectIds: (row.midterm_subjects ?? [])
      .map((item) => item.subject_id)
      .sort((a, b) => a.localeCompare(b)),
    chapterIds: (row.midterm_chapters ?? [])
      .map((item) => item.chapter_id)
      .sort((a, b) => a.localeCompare(b)),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function scalarRow(midterm: Partial<MidtermInput>): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  if (midterm.semesterId !== undefined) row.semester_id = midterm.semesterId;
  if (midterm.code !== undefined) row.code = midterm.code;
  if (midterm.name !== undefined) row.name = midterm.name;
  if (midterm.position !== undefined) row.position = midterm.position;
  if (midterm.isActive !== undefined) row.is_active = midterm.isActive;
  return row;
}

async function replaceScope(
  table: 'midterm_subjects' | 'midterm_chapters',
  column: 'subject_id' | 'chapter_id',
  midtermId: string,
  ids: string[],
): Promise<void> {
  const uniqueIds = [...new Set(ids)];
  if (uniqueIds.length === 0) {
    const { error } = await getSupabaseAdmin()
      .from(table)
      .delete()
      .eq('midterm_id', midtermId);
    failOnDbError(error, `Could not clear midterm ${table}.`);
    return;
  }

  // Add the new scope first. If the insert fails, the old scope stays intact
  // instead of leaving the midterm temporarily empty.
  const rows = uniqueIds.map((id) => ({ midterm_id: midtermId, [column]: id }));
  const { error } = await getSupabaseAdmin().from(table).upsert(rows);
  failOnDbError(error, `Could not save midterm ${table}.`);

  const { error: pruneError } = await getSupabaseAdmin()
    .from(table)
    .delete()
    .eq('midterm_id', midtermId)
    // PostgREST expects the `in` value list as a parenthesised string.
    .not(column, 'in', `(${uniqueIds.join(',')})`);
  failOnDbError(pruneError, `Could not prune midterm ${table}.`);
}

/** Midterm exam periods and their scopes are first-class relational rows. */
export class MidtermRepository {
  async list(semesterId?: string): Promise<Midterm[]> {
    let query = getSupabaseAdmin()
      .from('midterms')
      .select(COLUMNS)
      .order('position', { ascending: true })
      .order('name', { ascending: true });
    if (semesterId) query = query.eq('semester_id', semesterId);
    const { data, error } = await query.returns<MidtermRow[]>();
    failOnDbError(error, 'Could not load midterms.');
    return (data ?? []).map(toMidterm);
  }

  /**
   * Only one midterm can be current per semester. The service calls this after
   * saving the chosen midterm so a stale active row can never hijack scope.
   */
  async deactivateOthers(semesterId: string, keepId: string): Promise<void> {
    const { error } = await getSupabaseAdmin()
      .from('midterms')
      .update({ is_active: false })
      .eq('semester_id', semesterId)
      .eq('is_active', true)
      .neq('id', keepId);
    failOnDbError(error, 'Could not deactivate the other midterms.');
  }

  async findById(id: string): Promise<Midterm | null> {
    const { data, error } = await getSupabaseAdmin()
      .from('midterms')
      .select(COLUMNS)
      .eq('id', id)
      .maybeSingle<MidtermRow>();
    failOnDbError(error, 'Could not load the midterm.');
    return data ? toMidterm(data) : null;
  }

  async create(midterm: Midterm): Promise<Midterm> {
    const { data, error } = await getSupabaseAdmin()
      .from('midterms')
      .insert({
        ...scalarRow(midterm),
        id: midterm.id,
        created_at: midterm.createdAt,
        updated_at: midterm.updatedAt,
      })
      .select(COLUMNS)
      .single<MidtermRow>();
    failOnDbError(error, 'Could not create the midterm.');
    try {
      await replaceScope('midterm_subjects', 'subject_id', midterm.id, midterm.subjectIds);
      await replaceScope('midterm_chapters', 'chapter_id', midterm.id, midterm.chapterIds);
    } catch (scopeError) {
      const { error: rollbackError } = await getSupabaseAdmin()
        .from('midterms')
        .delete()
        .eq('id', midterm.id);
      failOnDbError(rollbackError, 'Could not roll back the midterm create.');
      throw scopeError;
    }
    return (await this.findById(midterm.id)) ?? toMidterm(data!);
  }

  async update(id: string, patch: Partial<MidtermInput>): Promise<Midterm> {
    const scalar = scalarRow(patch);
    if (Object.keys(scalar).length > 0 || patch.subjectIds || patch.chapterIds) {
      const { error } = await getSupabaseAdmin()
        .from('midterms')
        .update({ ...scalar, updated_at: new Date().toISOString() })
        .eq('id', id);
      failOnDbError(error, 'Could not update the midterm.');
    }
    const jobs: Promise<void>[] = [];
    if (patch.subjectIds) jobs.push(replaceScope('midterm_subjects', 'subject_id', id, patch.subjectIds));
    if (patch.chapterIds) jobs.push(replaceScope('midterm_chapters', 'chapter_id', id, patch.chapterIds));
    await Promise.all(jobs);
    const updated = await this.findById(id);
    if (!updated) throw new Error('Midterm not found.');
    return updated;
  }

  async delete(id: string): Promise<void> {
    const { error } = await getSupabaseAdmin().from('midterms').delete().eq('id', id);
    failOnDbError(error, 'Could not delete the midterm.');
  }
}
