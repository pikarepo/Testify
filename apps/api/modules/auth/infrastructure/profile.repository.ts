import type { IProfileRepository, ProfileSnapshot, Role } from 'app-domain';
import { NotFoundError } from 'app-domain';
import type { Id } from 'app-shared';
import { query, queryOne, transaction } from '../../../lib/db';

interface ProfileRow {
  id: Id;
  email: string;
  full_name: string;
  role: Role;
  created_at: Date | string;
  class_id: string | null;
  semester_id: string | null;
}

const COLUMNS = 'id, email, full_name, role, created_at, class_id, semester_id';

/** The only columns `updateProfile` may write. No other identifier compiles. */
type ProfileColumn = 'full_name' | 'role' | 'class_id' | 'semester_id';

function toProfile(row: ProfileRow): ProfileSnapshot {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    role: row.role,
    createdAt: new Date(row.created_at).toISOString(),
    classId: row.class_id ?? null,
    semesterId: row.semester_id ?? null,
  };
}

export class ProfileRepository implements IProfileRepository {
  async create(input: {
    id: Id;
    email: string;
    fullName: string;
    role: Role;
  }): Promise<ProfileSnapshot> {
    // Better Auth's user trigger may already have inserted this profile; the
    // upsert keeps signup idempotent while applying the bootstrap admin role.
    const row = await queryOne<ProfileRow>(
      `insert into public.profiles (id, email, full_name, role)
       values ($1, $2, $3, $4)
       on conflict (id) do update
         set email = excluded.email,
             full_name = excluded.full_name,
             role = excluded.role
       returning ${COLUMNS}`,
      [input.id, input.email, input.fullName, input.role],
      'Could not create the profile.',
    );
    if (!row) throw new NotFoundError('Profile was not created.');
    return toProfile(row);
  }

  async findById(id: Id): Promise<ProfileSnapshot | null> {
    const row = await queryOne<ProfileRow>(
      `select ${COLUMNS} from public.profiles where id = $1`,
      [id],
      'Could not load the profile.',
    );
    return row ? toProfile(row) : null;
  }

  async findByEmail(email: string): Promise<ProfileSnapshot | null> {
    const row = await queryOne<ProfileRow>(
      `select ${COLUMNS} from public.profiles where email = $1`,
      [email.trim().toLowerCase()],
      'Could not load the profile.',
    );
    return row ? toProfile(row) : null;
  }

  async listStudents(): Promise<ProfileSnapshot[]> {
    const rows = await query<ProfileRow>(
      `select ${COLUMNS} from public.profiles where role = 'student' order by full_name asc`,
      [],
      'Could not load students.',
    );
    return rows.map(toProfile);
  }

  /** Scoped read for callers that already know the ids they need. */
  async listByIds(ids: Id[]): Promise<ProfileSnapshot[]> {
    const scope = [...new Set(ids)];
    if (scope.length === 0) return [];
    const rows = await query<ProfileRow>(
      `select ${COLUMNS} from public.profiles where id = any($1::uuid[]) order by full_name asc`,
      [scope],
      'Could not load users.',
    );
    return rows.map(toProfile);
  }

  async listAll(): Promise<ProfileSnapshot[]> {
    const rows = await query<ProfileRow>(
      `select ${COLUMNS} from public.profiles order by full_name asc`,
      [],
      'Could not load users.',
    );
    return rows.map(toProfile);
  }

  async updateRole(id: Id, role: Role): Promise<ProfileSnapshot | null> {
    const row = await queryOne<ProfileRow>(
      `update public.profiles set role = $2 where id = $1 returning ${COLUMNS}`,
      [id, role],
      'Could not update the role.',
    );
    return row ? toProfile(row) : null;
  }

  async setClassroomIfUnset(id: Id, semesterId: Id, classId: Id): Promise<boolean> {
    const row = await queryOne<{ id: Id }>(
      `update public.profiles
       set semester_id = $2, class_id = $3
       where id = $1 and class_id is null
       returning id`,
      [id, semesterId, classId],
      'Could not save your class selection.',
    );
    return Boolean(row);
  }

  async updateProfile(
    id: Id,
    patch: {
      fullName?: string;
      role?: Role;
      classId?: Id | null;
      semesterId?: Id | null;
    },
  ): Promise<ProfileSnapshot | null> {
    const columns: string[] = [];
    const values: unknown[] = [id];
    const set = (column: ProfileColumn, value: unknown) => {
      values.push(value);
      columns.push(`${column} = $${values.length}`);
    };
    if (patch.fullName !== undefined) set('full_name', patch.fullName);
    if (patch.role !== undefined) set('role', patch.role);
    if (patch.classId !== undefined) set('class_id', patch.classId);
    if (patch.semesterId !== undefined) set('semester_id', patch.semesterId);
    if (columns.length === 0) return this.findById(id);

    const row = await queryOne<ProfileRow>(
      `update public.profiles set ${columns.join(', ')} where id = $1 returning ${COLUMNS}`,
      values,
      'Could not update the user.',
    );
    return row ? toProfile(row) : null;
  }

  async collectSubmissionStoragePaths(studentId: Id): Promise<string[]> {
    const rows = await query<{ storage_path: string }>(
      `select s.file_path as storage_path
         from public.assignment_submissions s
        where s.student_id = $1 and s.file_path is not null
       union all
       select p.storage_path
         from public.assignment_submission_pages p
         join public.assignment_submissions s on s.id = p.submission_id
        where s.student_id = $1`,
      [studentId],
      'Could not load user submission files.',
    );
    return rows.map((row) => row.storage_path);
  }

  async deleteById(id: Id): Promise<void> {
    // One transaction: a failed Better Auth user delete must not leave a
    // half-deleted account behind. Sessions and accounts cascade from "user".
    await transaction(async (client) => {
      await client.query('delete from public.profiles where id = $1', [id]);
      await client.query('delete from public."user" where id = $1', [id]);
    }, 'Could not delete the user.');
  }
}
