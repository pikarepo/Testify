import type { ClassRoom, Semester } from 'app-shared';
import { query, queryOne } from '../../../lib/db';
import {
  CLASS_COLUMNS,
  CODE_COLUMNS,
  normalizeEnrollmentCode,
  requireRow,
  SEMESTER_COLUMNS,
  toClass,
  toCodeRow,
  toSemester,
  type ClassRow,
  type EnrollmentCodeRow,
  type ResolvedEnrollmentCode,
  type SemesterRow,
} from './enrollment-shared';

export {
  normalizeEnrollmentCode,
  type EnrollmentCodeRow,
  type ResolvedEnrollmentCode,
} from './enrollment-shared';

export class EnrollmentRepository {
  async list(classId?: string): Promise<EnrollmentCodeRow[]> {
    const rows = await query<EnrollmentCodeRow>(
      `select ${CODE_COLUMNS} from public.class_enrollment_codes
       ${classId ? 'where class_id = $1' : ''}
       order by created_at desc`,
      classId ? [classId] : [],
      'Could not load enrollment codes.',
    );
    return rows.map(toCodeRow);
  }

  async findById(id: string): Promise<EnrollmentCodeRow | null> {
    const row = await queryOne<EnrollmentCodeRow>(
      `select ${CODE_COLUMNS} from public.class_enrollment_codes where id = $1`,
      [id],
      'Could not load the enrollment code.',
    );
    return row ? toCodeRow(row) : null;
  }

  async findByCode(code: string): Promise<ResolvedEnrollmentCode | null> {
    const normalized = normalizeEnrollmentCode(code);
    if (!normalized) return null;
    const row = await queryOne<EnrollmentCodeRow>(
      `select ${CODE_COLUMNS} from public.class_enrollment_codes
       where code_normalized = $1`,
      [normalized],
      'Could not verify the enrollment code.',
    );
    if (!row) return null;

    const classroom = await this.findClass(row.class_id);
    if (!classroom) return null;
    const semester = await this.findSemester(classroom.semesterId);
    return { row: toCodeRow(row), classroom, semester };
  }

  async findClass(classId: string): Promise<ClassRoom | null> {
    const row = await queryOne<ClassRow>(
      `select ${CLASS_COLUMNS} from public.classes where id = $1`,
      [classId],
      'Could not load the class.',
    );
    return row ? toClass(row) : null;
  }

  async findSemester(semesterId: string): Promise<Semester | null> {
    const row = await queryOne<SemesterRow>(
      `select ${SEMESTER_COLUMNS} from public.semesters where id = $1`,
      [semesterId],
      'Could not load the semester.',
    );
    return row ? toSemester(row) : null;
  }

  /** Class and semester names for admin listings, keyed by id. */
  async contextNames(): Promise<{
    classes: Map<string, string>;
    semesters: Map<string, string>;
  }> {
    const [classes, semesters] = await Promise.all([
      query<ClassRow>(
        `select ${CLASS_COLUMNS} from public.classes`,
        [],
        'Could not load classes.',
      ),
      query<SemesterRow>(
        `select ${SEMESTER_COLUMNS} from public.semesters`,
        [],
        'Could not load semesters.',
      ),
    ]);
    return {
      classes: new Map(classes.map((row) => [row.id, row.name])),
      semesters: new Map(semesters.map((row) => [row.id, row.name])),
    };
  }

  async findClassSemesterId(classId: string): Promise<string | null> {
    const row = await queryOne<{ semester_id: string }>(
      'select semester_id from public.classes where id = $1',
      [classId],
      'Could not load the class.',
    );
    return row?.semester_id ?? null;
  }

  async create(input: {
    classId: string;
    code: string;
    label: string;
    expiresAt: string | null;
    maxUses: number | null;
    createdBy: string | null;
  }): Promise<EnrollmentCodeRow> {
    const row = await queryOne<EnrollmentCodeRow>(
      `insert into public.class_enrollment_codes
         (class_id, code, code_normalized, label, expires_at, max_uses, created_by)
       values ($1, $2, $3, $4, $5, $6, $7)
       returning ${CODE_COLUMNS}`,
      [
        input.classId,
        input.code,
        normalizeEnrollmentCode(input.code),
        input.label,
        input.expiresAt,
        input.maxUses,
        input.createdBy,
      ],
      'Could not create the enrollment code.',
    );
    return toCodeRow(requireRow(row, 'Could not create the enrollment code.'));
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
    const columns: string[] = [];
    const values: unknown[] = [id];
    const set = (column: string, value: unknown) => {
      values.push(value);
      columns.push(`${column} = $${values.length}`);
    };
    if (patch.label !== undefined) set('label', patch.label);
    if (patch.isActive !== undefined) set('is_active', patch.isActive);
    if (patch.expiresAt !== undefined) set('expires_at', patch.expiresAt);
    if (patch.maxUses !== undefined) set('max_uses', patch.maxUses);
    if (columns.length === 0) {
      return requireRow(await this.findById(id), 'Could not update the enrollment code.');
    }
    const row = await queryOne<EnrollmentCodeRow>(
      `update public.class_enrollment_codes set ${columns.join(', ')}
       where id = $1 returning ${CODE_COLUMNS}`,
      values,
      'Could not update the enrollment code.',
    );
    return toCodeRow(requireRow(row, 'Could not update the enrollment code.'));
  }

  async delete(id: string): Promise<void> {
    await queryOne(
      'delete from public.class_enrollment_codes where id = $1 returning id',
      [id],
      'Could not delete the enrollment code.',
    );
  }

  /** Atomic usage increment; false when the code is no longer redeemable. */
  async consume(id: string): Promise<boolean> {
    const row = await queryOne<{ ok: boolean }>(
      'select public.consume_class_enrollment_code($1::uuid) as ok',
      [id],
      'Could not redeem the enrollment code.',
    );
    return row?.ok === true;
  }
}
