import type { ClassRoom, Semester } from 'app-shared';
import { toDatabaseError } from '../../../lib/db-errors';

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

export interface ClassRow {
  id: string;
  code: string;
  name: string;
  semester_id: string;
  is_active: boolean;
}

export interface SemesterRow {
  id: string;
  code: string;
  name: string;
  starts_on: string | null;
  ends_on: string | null;
  is_active: boolean;
}

export const CODE_COLUMNS =
  'id, class_id, code, code_normalized, label, is_active, expires_at, max_uses, use_count, created_by, created_at, last_used_at';
export const CLASS_COLUMNS = 'id, code, name, semester_id, is_active';
export const SEMESTER_COLUMNS = 'id, code, name, starts_on, ends_on, is_active';

export function toClass(row: ClassRow): ClassRoom {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    semesterId: row.semester_id,
    isActive: row.is_active,
  };
}

function isoDate(value: string | null): string | null {
  if (value === null) return null;
  return new Date(value).toISOString().slice(0, 10);
}

function isoTime(value: string | null): string | null {
  if (value === null) return null;
  return new Date(value).toISOString();
}

export function toCodeRow(row: EnrollmentCodeRow): EnrollmentCodeRow {
  return {
    ...row,
    created_at: isoTime(row.created_at)!,
    expires_at: isoTime(row.expires_at),
    last_used_at: isoTime(row.last_used_at),
  };
}

export function toSemester(row: SemesterRow): Semester {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    startsOn: isoDate(row.starts_on),
    endsOn: isoDate(row.ends_on),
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

export function requireRow<T>(row: T | null, message: string): T {
  if (!row) throw toDatabaseError(new Error(message), message);
  return row;
}
