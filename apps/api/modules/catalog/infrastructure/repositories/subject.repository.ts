import type { Subject } from 'app-shared';
import { execute, query, queryOne } from '../../../../lib/db';
import { type SubjectRow, softRead, toSubject } from './catalog-shared';

const SUBJECT_SELECT = 'id, slug, name, description, is_active';

export function listSubjects(classId?: string): Promise<Subject[]> {
  return softRead(async () => {
    if (classId) {
      const rows = await query<SubjectRow>(
        `select s.id, s.slug, s.name, s.description, s.is_active
           from public.class_subjects cs
           join public.subjects s on s.id = cs.subject_id
          where cs.class_id = $1`,
        [classId],
        'Could not load class subjects.',
      );
      return rows.map(toSubject);
    }
    const rows = await query<SubjectRow>(
      `select ${SUBJECT_SELECT} from public.subjects order by name asc`,
      [],
      'Could not load subjects.',
    );
    return rows.map(toSubject);
  }, 'subjects');
}

export async function findSubject(subjectId: string): Promise<Subject | null> {
  const row = await queryOne<SubjectRow>(
    `select ${SUBJECT_SELECT} from public.subjects where id = $1`,
    [subjectId],
    'Could not load the subject.',
  );
  return row ? toSubject(row) : null;
}

export async function isSubjectAssigned(classId: string, subjectId: string): Promise<boolean> {
  const row = await queryOne<{ class_id: string }>(
    `select class_id from public.class_subjects
      where class_id = $1 and subject_id = $2`,
    [classId, subjectId],
    'Could not check the class subject assignment.',
  );
  return Boolean(row);
}

export async function listUserNames(): Promise<Array<{ id: string; fullName: string }>> {
  const rows = await query<{ id: string; full_name: string }>(
    'select id, full_name from public.profiles',
    [],
    'Could not load user names.',
  );
  return rows.map((row) => ({ id: row.id, fullName: row.full_name }));
}

export async function findUserClass(
  userId: string,
): Promise<{ classId: string | null; semesterId: string | null }> {
  const row = await queryOne<{ class_id: string | null; semester_id: string | null }>(
    'select class_id, semester_id from public.profiles where id = $1',
    [userId],
    'Could not load the user classroom.',
  );
  return { classId: row?.class_id ?? null, semesterId: row?.semester_id ?? null };
}

export async function createSubject(input: {
  slug: string;
  name: string;
  description: string;
}): Promise<Subject> {
  const row = await queryOne<SubjectRow>(
    `insert into public.subjects (slug, name, description)
     values ($1, $2, $3)
     returning ${SUBJECT_SELECT}`,
    [input.slug, input.name, input.description],
    'Could not create the subject.',
  );
  return toSubject(row!);
}

export async function updateSubject(
  id: string,
  input: Partial<{ slug: string; name: string; description: string; isActive: boolean }>,
): Promise<Subject> {
  const columns: string[] = [];
  const values: unknown[] = [];
  const set = (column: string, value: unknown) => {
    values.push(value);
    columns.push(`${column} = $${values.length}`);
  };
  if (input.slug !== undefined) set('slug', input.slug);
  if (input.name !== undefined) set('name', input.name);
  if (input.description !== undefined) set('description', input.description);
  if (input.isActive !== undefined) set('is_active', input.isActive);
  if (columns.length === 0) {
    const existing = await queryOne<SubjectRow>(
      `select ${SUBJECT_SELECT} from public.subjects where id = $1`,
      [id],
      'Could not update the subject.',
    );
    return toSubject(existing!);
  }
  values.push(id);
  const row = await queryOne<SubjectRow>(
    `update public.subjects set ${columns.join(', ')}
     where id = $${values.length}
     returning ${SUBJECT_SELECT}`,
    values,
    'Could not update the subject.',
  );
  return toSubject(row!);
}

export async function deleteSubject(id: string): Promise<void> {
  await execute('delete from public.subjects where id = $1', [id], 'Could not delete the subject.');
}

export async function assignSubject(classId: string, subjectId: string): Promise<void> {
  await execute(
    `insert into public.class_subjects (class_id, subject_id)
     values ($1, $2)
     on conflict (class_id, subject_id) do nothing`,
    [classId, subjectId],
    'Could not assign the subject.',
  );
}

export async function unassignSubject(classId: string, subjectId: string): Promise<void> {
  await execute(
    'delete from public.class_subjects where class_id = $1 and subject_id = $2',
    [classId, subjectId],
    'Could not remove the subject assignment.',
  );
}

export async function setClassroom(
  userId: string,
  semesterId: string,
  classId: string,
): Promise<void> {
  await execute(
    'update public.profiles set semester_id = $1, class_id = $2 where id = $3',
    [semesterId, classId, userId],
    'Could not save your class selection.',
  );
}
