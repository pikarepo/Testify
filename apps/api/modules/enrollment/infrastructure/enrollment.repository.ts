import type { ClassRoom, Semester } from 'app-shared';
import { getSupabaseAdmin } from '../../../lib/supabase';
import { failOnDbError } from '../../../lib/supabase-errors';

export interface EnrollmentCodeRow {
  id: string;
  class_id: string;
  code: string;
  code_normalized: string;
  label: string;
  is_active: boolean;
  expires_at: string | null;
  max_uses: number | null;
  use_count: number;
  created_by: string | null;
  created_at: string;
  last_used_at: string | null;
}

interface ClassRow {
  id: string;
  code: string;
  name: string;
  semester_id: string;
  is_active: boolean;
}

interface SemesterRow {
  id: string;
  code: string;
  name: string;
  starts_on: string | null;
  ends_on: string | null;
  is_active: boolean;
}

const CODE_COLUMNS =
  'id, class_id, code, code_normalized, label, is_active, expires_at, max_uses, use_count, created_by, created_at, last_used_at';
const CLASS_COLUMNS = 'id, code, name, semester_id, is_active';
const SEMESTER_COLUMNS = 'id, code, name, starts_on, ends_on, is_active';

function toClass(row: ClassRow): ClassRoom {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    semesterId: row.semester_id,
    isActive: row.is_active,
  };
}

function toSemester(row: SemesterRow): Semester {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    isActive: row.is_active,
  };
}

/** Same canonical form as the database trigger: upper-case, alphanumerics only. */
export function normalizeEnrollmentCode(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export interface ResolvedEnrollmentCode {
  row: EnrollmentCodeRow;
  classroom: ClassRoom;
  semester: Semester | null;
}

export class EnrollmentRepository {
  async list(classId?: string): Promise<EnrollmentCodeRow[]> {
    let query = getSupabaseAdmin()
      .from('class_enrollment_codes')
      .select(CODE_COLUMNS)
      .order('created_at', { ascending: false });
    if (classId) query = query.eq('class_id', classId);
    const { data, error } = await query.returns<EnrollmentCodeRow[]>();
    failOnDbError(error, 'Could not load enrollment codes.');
    return data ?? [];
  }

  async findById(id: string): Promise<EnrollmentCodeRow | null> {
    const { data, error } = await getSupabaseAdmin()
      .from('class_enrollment_codes')
      .select(CODE_COLUMNS)
      .eq('id', id)
      .maybeSingle<EnrollmentCodeRow>();
    failOnDbError(error, 'Could not load the enrollment code.');
    return data ?? null;
  }

  async findByCode(code: string): Promise<ResolvedEnrollmentCode | null> {
    const normalized = normalizeEnrollmentCode(code);
    if (!normalized) return null;
    const { data, error } = await getSupabaseAdmin()
      .from('class_enrollment_codes')
      .select(CODE_COLUMNS)
      .eq('code_normalized', normalized)
      .maybeSingle<EnrollmentCodeRow>();
    failOnDbError(error, 'Could not verify the enrollment code.');
    if (!data) return null;

    const classroom = await this.findClass(data.class_id);
    if (!classroom) return null;
    const semester = await this.findSemester(classroom.semesterId);
    return { row: data, classroom, semester };
  }

  async findClass(classId: string): Promise<ClassRoom | null> {
    const { data, error } = await getSupabaseAdmin()
      .from('classes')
      .select(CLASS_COLUMNS)
      .eq('id', classId)
      .maybeSingle<ClassRow>();
    failOnDbError(error, 'Could not load the class.');
    return data ? toClass(data) : null;
  }

  async findSemester(semesterId: string): Promise<Semester | null> {
    const { data, error } = await getSupabaseAdmin()
      .from('semesters')
      .select(SEMESTER_COLUMNS)
      .eq('id', semesterId)
      .maybeSingle<SemesterRow>();
    failOnDbError(error, 'Could not load the semester.');
    return data ? toSemester(data) : null;
  }

  /** Class and semester names for admin listings, keyed by id. */
  async contextNames(): Promise<{
    classes: Map<string, string>;
    semesters: Map<string, string>;
  }> {
    const db = getSupabaseAdmin();
    const [classes, semesters] = await Promise.all([
      db.from('classes').select(CLASS_COLUMNS).returns<ClassRow[]>(),
      db.from('semesters').select(SEMESTER_COLUMNS).returns<SemesterRow[]>(),
    ]);
    failOnDbError(classes.error, 'Could not load classes.');
    failOnDbError(semesters.error, 'Could not load semesters.');
    return {
      classes: new Map((classes.data ?? []).map((row) => [row.id, row.name])),
      semesters: new Map((semesters.data ?? []).map((row) => [row.id, row.name])),
    };
  }

  async findClassSemesterId(classId: string): Promise<string | null> {
    const { data, error } = await getSupabaseAdmin()
      .from('classes')
      .select('semester_id')
      .eq('id', classId)
      .maybeSingle<{ semester_id: string }>();
    failOnDbError(error, 'Could not load the class.');
    return data?.semester_id ?? null;
  }

  async create(input: {
    classId: string;
    code: string;
    label: string;
    expiresAt: string | null;
    maxUses: number | null;
    createdBy: string | null;
  }): Promise<EnrollmentCodeRow> {
    const { data, error } = await getSupabaseAdmin()
      .from('class_enrollment_codes')
      .insert({
        class_id: input.classId,
        code: input.code,
        code_normalized: normalizeEnrollmentCode(input.code),
        label: input.label,
        expires_at: input.expiresAt,
        max_uses: input.maxUses,
        created_by: input.createdBy,
      })
      .select(CODE_COLUMNS)
      .single<EnrollmentCodeRow>();
    failOnDbError(error, 'Could not create the enrollment code.');
    return data!;
  }

  async update(
    id: string,
    patch: {
      label?: string;
      isActive?: boolean;
      expiresAt?: string | null;
      maxUses?: number | null;
    },
  ): Promise<EnrollmentCodeRow> {
    const row: Record<string, unknown> = {};
    if (patch.label !== undefined) row.label = patch.label;
    if (patch.isActive !== undefined) row.is_active = patch.isActive;
    if (patch.expiresAt !== undefined) row.expires_at = patch.expiresAt;
    if (patch.maxUses !== undefined) row.max_uses = patch.maxUses;
    const { data, error } = await getSupabaseAdmin()
      .from('class_enrollment_codes')
      .update(row)
      .eq('id', id)
      .select(CODE_COLUMNS)
      .single<EnrollmentCodeRow>();
    failOnDbError(error, 'Could not update the enrollment code.');
    return data!;
  }

  async delete(id: string): Promise<void> {
    const { error } = await getSupabaseAdmin().from('class_enrollment_codes').delete().eq('id', id);
    failOnDbError(error, 'Could not delete the enrollment code.');
  }

  /** Atomic usage increment; false when the code is no longer redeemable. */
  async consume(id: string): Promise<boolean> {
    const { data, error } = await getSupabaseAdmin().rpc('consume_class_enrollment_code', {
      p_id: id,
    });
    failOnDbError(error, 'Could not redeem the enrollment code.');
    return data === true;
  }
}
