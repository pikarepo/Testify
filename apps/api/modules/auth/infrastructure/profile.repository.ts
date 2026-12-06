import { NotFoundError, type IProfileRepository, type ProfileSnapshot, type Role } from 'app-domain';
import { fetchAllPages } from '../../../lib/pagination';
import { failOnDbError } from '../../../lib/supabase-errors';
import { getSupabaseAdmin } from '../../../lib/supabase';

interface ProfileRow {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  created_at: string;
  class_id?: string | null;
  semester_id?: string | null;
}

function toProfile(row: ProfileRow): ProfileSnapshot {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    role: row.role,
    createdAt: row.created_at,
    classId: row.class_id ?? null,
    semesterId: row.semester_id ?? null,
  };
}

const BASE_COLUMNS = 'id, email, full_name, role, created_at';
const FULL_COLUMNS = `${BASE_COLUMNS}, class_id, semester_id`;

/** Probe the optional classroom columns once, not on every authenticated request. */
let columnsPromise: Promise<string> | null = null;
function profileColumns(): Promise<string> {
  return (columnsPromise ??= (async () => {
    const { error } = await getSupabaseAdmin().from('profiles').select('class_id').limit(1);
    return error ? BASE_COLUMNS : FULL_COLUMNS;
  })());
}

export class ProfileRepository implements IProfileRepository {
  async create(input: {
    id: string;
    email: string;
    fullName: string;
    role: Role;
  }): Promise<ProfileSnapshot> {
    // The auth.users trigger may already have inserted this profile; upsert
    // keeps signup idempotent while still applying the bootstrap admin role.
    const { data, error } = await getSupabaseAdmin()
      .from('profiles')
      .upsert(
        {
          id: input.id,
          email: input.email,
          full_name: input.fullName,
          role: input.role,
        },
        { onConflict: 'id' },
      )
      .select(await profileColumns())
      .single<ProfileRow>();

    failOnDbError(error, 'Could not create the profile.');
    if (!data) throw new NotFoundError('Profile was not created.');
    return toProfile(data);
  }

  async findById(id: string): Promise<ProfileSnapshot | null> {
    const { data, error } = await getSupabaseAdmin()
      .from('profiles')
      .select(await profileColumns())
      .eq('id', id)
      .maybeSingle<ProfileRow>();

    failOnDbError(error, 'Could not load the profile.');
    return data ? toProfile(data) : null;
  }

  async findByEmail(email: string): Promise<ProfileSnapshot | null> {
    const { data, error } = await getSupabaseAdmin()
      .from('profiles')
      .select(await profileColumns())
      .eq('email', email.trim().toLowerCase())
      .maybeSingle<ProfileRow>();

    failOnDbError(error, 'Could not load the profile.');
    return data ? toProfile(data) : null;
  }

  async listStudents(): Promise<ProfileSnapshot[]> {
    const columns = await profileColumns();
    const rows = await fetchAllPages<ProfileRow>(async (offset, limit) => {
      const { data, error } = await getSupabaseAdmin()
        .from('profiles')
        .select(columns)
        .eq('role', 'student')
        .order('full_name', { ascending: true })
        .range(offset, offset + limit - 1)
        .returns<ProfileRow[]>();
      failOnDbError(error, 'Could not load students.');
      return data ?? [];
    });
    return rows.map(toProfile);
  }

  async listAll(): Promise<ProfileSnapshot[]> {
    const columns = await profileColumns();
    const rows = await fetchAllPages<ProfileRow>(async (offset, limit) => {
      const { data, error } = await getSupabaseAdmin()
        .from('profiles')
        .select(columns)
        .order('full_name', { ascending: true })
        .range(offset, offset + limit - 1)
        .returns<ProfileRow[]>();
      failOnDbError(error, 'Could not load users.');
      return data ?? [];
    });
    return rows.map(toProfile);
  }

  async updateRole(id: string, role: Role): Promise<ProfileSnapshot | null> {
    const { data, error } = await getSupabaseAdmin()
      .from('profiles')
      .update({ role })
      .eq('id', id)
      .select(await profileColumns())
      .maybeSingle<ProfileRow>();

    failOnDbError(error, 'Could not update the role.');
    return data ? toProfile(data) : null;
  }

  async setClassroomIfUnset(id: string, semesterId: string, classId: string): Promise<boolean> {
    const { data, error } = await getSupabaseAdmin()
      .from('profiles')
      .update({ semester_id: semesterId, class_id: classId })
      .eq('id', id)
      .is('class_id', null)
      .select('id')
      .maybeSingle<{ id: string }>();

    failOnDbError(error, 'Could not save your class selection.');
    return Boolean(data);
  }

  async updateProfile(
    id: string,
    patch: {
      fullName?: string;
      role?: Role;
      classId?: string | null;
      semesterId?: string | null;
    },
  ): Promise<ProfileSnapshot | null> {
    const row: Record<string, unknown> = {};
    if (patch.fullName !== undefined) row.full_name = patch.fullName;
    if (patch.role !== undefined) row.role = patch.role;
    if (patch.classId !== undefined) row.class_id = patch.classId;
    if (patch.semesterId !== undefined) row.semester_id = patch.semesterId;

    const { data, error } = await getSupabaseAdmin()
      .from('profiles')
      .update(row)
      .eq('id', id)
      .select(await profileColumns())
      .maybeSingle<ProfileRow>();

    failOnDbError(error, 'Could not update the user.');
    return data ? toProfile(data) : null;
  }

  async deleteById(id: string): Promise<void> {
    const admin = getSupabaseAdmin();
    // Keep a snapshot so a failed Auth deletion can be compensated instead of
    // leaving no profile row for an account that still exists.
    const snapshot = await this.findById(id);

    // Remove the dependent row first: if the Auth user is deleted first and
    // this fails, the profile stays visible in listings with no way to log in.
    const { error } = await admin.from('profiles').delete().eq('id', id);
    failOnDbError(error, 'Could not delete the user profile.');

    const { error: authError } = await admin.auth.admin.deleteUser(id);
    if (authError) {
      // An Auth user that is already gone still counts as a successful delete.
      const msg = authError.message?.toLowerCase() ?? '';
      if (!msg.includes('not found')) {
        console.error('[api] could not delete the auth user after profile removal:', authError);
        if (snapshot) {
          const row: Record<string, unknown> = {
            id: snapshot.id,
            email: snapshot.email,
            full_name: snapshot.fullName,
            role: snapshot.role,
            created_at: snapshot.createdAt,
          };
          if ((await profileColumns()).includes('class_id')) {
            row.class_id = snapshot.classId;
            row.semester_id = snapshot.semesterId;
          }
          const { error: restoreError } = await admin
            .from('profiles')
            .upsert(row, { onConflict: 'id' });
          if (restoreError) {
            console.error('[api] could not restore the profile after auth deletion failure:', restoreError);
          }
        }
        failOnDbError(
          { ...authError, code: authError.status?.toString() ?? 'AUTH_ERROR' } as any,
          'Could not delete the user.',
        );
      }
    }
  }
}
