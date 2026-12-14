import type { Id, Midterm } from 'app-shared';
import type { PoolClient } from 'pg';
import { query, queryOne, requireRow, transaction } from '../../../lib/db';

interface MidtermRow {
  id: Id;
  semester_id: string;
  code: string;
  name: string;
  position: number;
  is_active: boolean;
  created_at: Date | string;
  updated_at: Date | string;
  subject_ids: string[] | null;
  chapter_ids: string[] | null;
}

const SELECT_MIDTERM = `
  select m.id, m.semester_id, m.code, m.name, m.position, m.is_active,
         m.created_at, m.updated_at,
         (select coalesce(json_agg(ms.subject_id order by ms.subject_id), '[]'::json)
            from public.midterm_subjects ms where ms.midterm_id = m.id) as subject_ids,
         (select coalesce(json_agg(mc.chapter_id order by mc.chapter_id), '[]'::json)
            from public.midterm_chapters mc where mc.midterm_id = m.id) as chapter_ids
  from public.midterms m`;

type MidtermInput = Omit<Midterm, 'id' | 'createdAt' | 'updatedAt'>;

function toMidterm(row: MidtermRow): Midterm {
  return {
    id: row.id,
    semesterId: row.semester_id,
    code: row.code,
    name: row.name,
    position: row.position,
    isActive: row.is_active,
    subjectIds: row.subject_ids ?? [],
    chapterIds: row.chapter_ids ?? [],
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

/** The only columns `update` may write. No other identifier compiles. */
type MidtermColumn = 'semester_id' | 'code' | 'name' | 'position' | 'is_active' | 'updated_at';

async function replaceScope(
  client: PoolClient,
  table: 'midterm_subjects' | 'midterm_chapters',
  column: 'subject_id' | 'chapter_id',
  midtermId: Id,
  ids: Id[],
): Promise<void> {
  await client.query(`delete from public.${table} where midterm_id = $1`, [midtermId]);
  const uniqueIds = [...new Set(ids)];
  if (uniqueIds.length === 0) return;
  await client.query(
    `insert into public.${table} (midterm_id, ${column})
     select $1, unnest($2::uuid[])
     on conflict do nothing`,
    [midtermId, uniqueIds],
  );
}

/** Midterm exam periods and their scopes are first-class relational rows. */
export class MidtermRepository {
  async list(semesterId?: Id): Promise<Midterm[]> {
    const rows = await query<MidtermRow>(
      `${SELECT_MIDTERM}
       ${semesterId ? 'where m.semester_id = $1' : ''}
       order by m.position asc, m.name asc`,
      semesterId ? [semesterId] : [],
      'Could not load midterms.',
    );
    return rows.map(toMidterm);
  }

  /**
   * Only one midterm can be current per semester. The service calls this after
   * saving the chosen midterm so a stale active row can never hijack scope.
   */
  async deactivateOthers(semesterId: Id, keepId: Id): Promise<void> {
    await queryOne(
      `update public.midterms
       set is_active = false
       where semester_id = $1 and is_active = true and id <> $2
       returning id`,
      [semesterId, keepId],
      'Could not deactivate the other midterms.',
    );
  }

  async findById(id: Id): Promise<Midterm | null> {
    const row = await queryOne<MidtermRow>(
      `${SELECT_MIDTERM} where m.id = $1`,
      [id],
      'Could not load the midterm.',
    );
    return row ? toMidterm(row) : null;
  }

  async create(midterm: Midterm): Promise<Midterm> {
    await transaction(async (client) => {
      await client.query(
        `insert into public.midterms
           (id, semester_id, code, name, position, is_active, created_at, updated_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          midterm.id,
          midterm.semesterId,
          midterm.code,
          midterm.name,
          midterm.position,
          midterm.isActive,
          midterm.createdAt,
          midterm.updatedAt,
        ],
      );
      await replaceScope(client, 'midterm_subjects', 'subject_id', midterm.id, midterm.subjectIds);
      await replaceScope(client, 'midterm_chapters', 'chapter_id', midterm.id, midterm.chapterIds);
    }, 'Could not create the midterm.');
    const created = await this.findById(midterm.id);
    return requireRow(created, 'Could not create the midterm.');
  }

  async update(id: Id, patch: Partial<MidtermInput>): Promise<Midterm> {
    await transaction(async (client) => {
      const columns: string[] = [];
      const values: unknown[] = [];
      // The column type is the allowlist: no other identifier compiles.
      const set = (column: MidtermColumn, value: unknown) => {
        values.push(value);
        columns.push(`${column} = $${values.length}`);
      };
      if (patch.semesterId !== undefined) set('semester_id', patch.semesterId);
      if (patch.code !== undefined) set('code', patch.code);
      if (patch.name !== undefined) set('name', patch.name);
      if (patch.position !== undefined) set('position', patch.position);
      if (patch.isActive !== undefined) set('is_active', patch.isActive);

      if (columns.length > 0 || patch.subjectIds || patch.chapterIds) {
        set('updated_at', new Date().toISOString());
        values.push(id);
        await client.query(
          `update public.midterms set ${columns.join(', ')} where id = $${values.length}`,
          values,
        );
      }
      if (patch.subjectIds) {
        await replaceScope(client, 'midterm_subjects', 'subject_id', id, patch.subjectIds);
      }
      if (patch.chapterIds) {
        await replaceScope(client, 'midterm_chapters', 'chapter_id', id, patch.chapterIds);
      }
    }, 'Could not update the midterm.');

    const updated = await this.findById(id);
    if (!updated) throw new Error('Midterm not found.');
    return updated;
  }

  async delete(id: Id): Promise<void> {
    await queryOne(
      'delete from public.midterms where id = $1 returning id',
      [id],
      'Could not delete the midterm.',
    );
  }
}
