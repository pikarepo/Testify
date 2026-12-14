import type { Id, Subject } from 'app-shared';
import { execute, query, queryOne, requireRow } from '../../../../lib/db';
import { type SubjectRow, softRead, toSubject } from './catalog-shared';

const SUBJECT_SELECT = 'id, slug, name, description, is_active';

export function listSubjects(classId?: Id): Promise<Subject[]> {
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

export async function findSubject(subjectId: Id): Promise<Subject | null> {
  const row = await queryOne<SubjectRow>(
    `select ${SUBJECT_SELECT} from public.subjects where id = $1`,
    [subjectId],
    'Could not load the subject.',
  );
  return row ? toSubject(row) : null;
}

export async function isSubjectAssigned(classId: Id, subjectId: Id): Promise<boolean> {
  const row = await queryOne<{ class_id: string }>(
    `select class_id from public.class_subjects
      where class_id = $1 and subject_id = $2`,
    [classId, subjectId],
    'Could not check the class subject assignment.',
  );
  return Boolean(row);
}

/** Display names for the given users, or for every user when ids are omitted. */
export async function listUserNames(
  ids?: readonly string[],
): Promise<Array<{ id: Id; fullName: string }>> {
  const scope = ids ? [...new Set(ids)] : null;
  if (scope?.length === 0) return [];
  const filter = scope ? ' where id = any($1::uuid[])' : '';
  const params = scope ? [scope] : [];
  const rows = await query<{ id: Id; full_name: string }>(
    `select id, full_name from public.profiles${filter}`,
    params,
    'Could not load user names.',
  );
  return rows.map((row) => ({ id: row.id, fullName: row.full_name }));
}

/** Class and semester for many users in one round trip, keyed by user id. */
export async function findUserClasses(
  userIds: readonly string[],
): Promise<Map<Id, { classId: Id | null; semesterId: Id | null }>> {
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return new Map();
  const rows = await query<{ id: Id; class_id: string | null; semester_id: string | null }>(
    'select id, class_id, semester_id from public.profiles where id = any($1::uuid[])',
    [ids],
    'Could not load the users classrooms.',
  );
  const classes = rows.map(
    (row) =>
      [row.id, { classId: row.class_id ?? null, semesterId: row.semester_id ?? null }] as const,
  );
  return new Map(classes);
}

export async function findUserClass(
  userId: Id,
): Promise<{ classId: Id | null; semesterId: Id | null }> {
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
  return toSubject(requireRow(row, 'Could not create the subject.'));
}

export async function updateSubject(
  id: Id,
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
    return toSubject(requireRow(existing, 'Could not update the subject.'));
  }
  values.push(id);
  const row = await queryOne<SubjectRow>(
    `update public.subjects set ${columns.join(', ')}
     where id = $${values.length}
     returning ${SUBJECT_SELECT}`,
    values,
    'Could not update the subject.',
  );
  return toSubject(requireRow(row, 'Could not update the subject.'));
}

export async function deleteSubject(id: Id): Promise<void> {
  await execute('delete from public.subjects where id = $1', [id], 'Could not delete the subject.');
}

export async function assignSubject(classId: Id, subjectId: Id): Promise<void> {
  await execute(
    `insert into public.class_subjects (class_id, subject_id)
     values ($1, $2)
     on conflict (class_id, subject_id) do nothing`,
    [classId, subjectId],
    'Could not assign the subject.',
  );
}

export async function unassignSubject(classId: Id, subjectId: Id): Promise<void> {
  await execute(
    'delete from public.class_subjects where class_id = $1 and subject_id = $2',
    [classId, subjectId],
    'Could not remove the subject assignment.',
  );
}

export async function setClassroom(userId: Id, semesterId: Id, classId: Id): Promise<void> {
  await execute(
    'update public.profiles set semester_id = $1, class_id = $2 where id = $3',
    [semesterId, classId, userId],
    'Could not save your class selection.',
  );
}
