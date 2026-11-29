import { NotFoundError, type IProfileRepository, type ProfileSnapshot, type Role } from 'app-domain';
import { MAX_LIST_ROWS } from '../../../lib/pagination';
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
let classColumnsAvailable = true;

/** Keeps auth working until migration 0004 adds classroom columns. */
async function profileColumns(): Promise<string> {
  if (!classColumnsAvailable) return BASE_COLUMNS;
  const { error } = await getSupabaseAdmin().from('profiles').select('class_id').limit(1);
  if (error) {
    classColumnsAvailable = false;
    return BASE_COLUMNS;
  }
  return FULL_COLUMNS;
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
    const { data, error } = await getSupabaseAdmin()
      .from('profiles')
      .select(await profileColumns())
      .eq('role', 'student')
      .order('full_name', { ascending: true })
      .returns<ProfileRow[]>();

    failOnDbError(error, 'Could not load students.');
    return (data ?? []).map(toProfile);
  }

  async listAll(): Promise<ProfileSnapshot[]> {
    const { data, error } = await getSupabaseAdmin()
      .from('profiles')
      .select(await profileColumns())
      .order('full_name', { ascending: true })
      .limit(MAX_LIST_ROWS)
      .returns<ProfileRow[]>();

    failOnDbError(error, 'Could not load users.');
    return (data ?? []).map(toProfile);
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
    const { error: authError } = await admin.auth.admin.deleteUser(id);
    if (authError) {
      // If auth user already missing, still try to clean profile row.
      const msg = authError.message?.toLowerCase() ?? '';
      if (!msg.includes('not found')) {
        failOnDbError({ ...authError, code: authError.status?.toString() ?? 'AUTH_ERROR' } as any, 'Could not delete the user.');
      }
    }
    const { error } = await admin.from('profiles').delete().eq('id', id);
    failOnDbError(error, 'Could not delete the user profile.');
  }
}
