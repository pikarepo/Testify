import type { ClassRoom, Id, Semester } from 'app-shared';
import { execute, query, queryOne, requireRow } from '../../../../lib/db';
import { type ClassRow, type SemesterRow, softRead, toClass, toSemester } from './catalog-shared';

/** Dates are returned as text so the DTO keeps the original `YYYY-MM-DD` form. */
const SEMESTER_SELECT =
  'id, code, name, starts_on::text as starts_on, ends_on::text as ends_on, is_active';
const CLASS_SELECT = 'id, code, name, semester_id, is_active';

export function listSemesters(): Promise<Semester[]> {
  return softRead(async () => {
    const rows = await query<SemesterRow>(
      `select ${SEMESTER_SELECT} from public.semesters order by starts_on desc`,
      [],
      'Could not load semesters.',
    );
    return rows.map(toSemester);
  }, 'semesters');
}

export async function createSemester(input: {
  code: string;
  name: string;
  startsOn?: string | null;
  endsOn?: string | null;
}): Promise<Semester> {
  const row = await queryOne<SemesterRow>(
    `insert into public.semesters (code, name, starts_on, ends_on)
     values ($1, $2, $3, $4)
     returning ${SEMESTER_SELECT}`,
    [input.code, input.name, input.startsOn ?? null, input.endsOn ?? null],
    'Could not create the semester.',
  );
  return toSemester(requireRow(row, 'Could not create the semester.'));
}

/** The only columns this file may write. No other identifier compiles. */
type WritableColumn = 'code' | 'name' | 'starts_on' | 'ends_on' | 'is_active' | 'semester_id';

export async function updateSemester(
  id: Id,
  input: Partial<{
    code: string;
    name: string;
    startsOn?: string | null;
    endsOn?: string | null;
    isActive: boolean;
  }>,
): Promise<Semester> {
  const columns: string[] = [];
  const values: unknown[] = [];
  const set = (column: WritableColumn, value: unknown) => {
    values.push(value);
    columns.push(`${column} = $${values.length}`);
  };
  if (input.code !== undefined) set('code', input.code);
  if (input.name !== undefined) set('name', input.name);
  if (input.startsOn !== undefined) set('starts_on', input.startsOn || null);
  if (input.endsOn !== undefined) set('ends_on', input.endsOn || null);
  if (input.isActive !== undefined) set('is_active', input.isActive);
  if (columns.length === 0) {
    const existing = await queryOne<SemesterRow>(
      `select ${SEMESTER_SELECT} from public.semesters where id = $1`,
      [id],
      'Could not update the semester.',
    );
    return toSemester(requireRow(existing, 'Could not update the semester.'));
  }
  values.push(id);
  const row = await queryOne<SemesterRow>(
    `update public.semesters set ${columns.join(', ')}
     where id = $${values.length}
     returning ${SEMESTER_SELECT}`,
    values,
    'Could not update the semester.',
  );
  return toSemester(requireRow(row, 'Could not update the semester.'));
}

export async function deleteSemester(id: Id): Promise<void> {
  await execute(
    'delete from public.semesters where id = $1',
    [id],
    'Could not delete the semester.',
  );
}

export function listClasses(semesterId?: Id): Promise<ClassRoom[]> {
  return softRead(async () => {
    const rows = semesterId
      ? await query<ClassRow>(
          `select ${CLASS_SELECT} from public.classes where semester_id = $1 order by code asc`,
          [semesterId],
          'Could not load classes.',
        )
      : await query<ClassRow>(
          `select ${CLASS_SELECT} from public.classes order by code asc`,
          [],
          'Could not load classes.',
        );
    return rows.map(toClass);
  }, 'classes');
}

export async function createClass(input: {
  code: string;
  name: string;
  semesterId: Id;
}): Promise<ClassRoom> {
  const row = await queryOne<ClassRow>(
    `insert into public.classes (code, name, semester_id)
     values ($1, $2, $3)
     returning ${CLASS_SELECT}`,
    [input.code, input.name, input.semesterId],
    'Could not create the class.',
  );
  return toClass(requireRow(row, 'Could not create the class.'));
}

export async function updateClass(
  id: Id,
  input: Partial<{
    code: string;
    name: string;
    semesterId: Id;
    isActive: boolean;
  }>,
): Promise<ClassRoom> {
  const columns: string[] = [];
  const values: unknown[] = [];
  const set = (column: WritableColumn, value: unknown) => {
    values.push(value);
    columns.push(`${column} = $${values.length}`);
  };
  if (input.code !== undefined) set('code', input.code);
  if (input.name !== undefined) set('name', input.name);
  if (input.semesterId !== undefined) set('semester_id', input.semesterId);
  if (input.isActive !== undefined) set('is_active', input.isActive);
  if (columns.length === 0) {
    const existing = await queryOne<ClassRow>(
      `select ${CLASS_SELECT} from public.classes where id = $1`,
      [id],
      'Could not update the class.',
    );
    return toClass(requireRow(existing, 'Could not update the class.'));
  }
  values.push(id);
  const row = await queryOne<ClassRow>(
    `update public.classes set ${columns.join(', ')}
     where id = $${values.length}
     returning ${CLASS_SELECT}`,
    values,
    'Could not update the class.',
  );
  return toClass(requireRow(row, 'Could not update the class.'));
}

export async function deleteClass(id: Id): Promise<void> {
  await execute('delete from public.classes where id = $1', [id], 'Could not delete the class.');
}

export async function findClass(classId: Id): Promise<ClassRoom | null> {
  const row = await queryOne<ClassRow>(
    `select ${CLASS_SELECT} from public.classes where id = $1`,
    [classId],
    'Could not load the class.',
  );
  return row ? toClass(row) : null;
}
