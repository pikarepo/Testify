import type { AssignmentType, Id, QuizAssignment } from 'app-shared';
import type { PoolClient } from 'pg';
import {
  type DifficultyModeValue,
  normalizeDifficultyMode,
  normalizeQuestionKinds,
  type QuestionKindValue,
} from './question-kind';
import { ALL_QUESTION_TYPES, normalizeQuestionTypes } from './repositories/question-types';

export interface AssignmentRow {
  id: Id;
  title: string;
  description: string;
  class_id: string;
  midterm_id: string | null;
  student_id: string | null;
  subject_id: string;
  chapter_id: string | null;
  question_count: number;
  due_at: Date | string | null;
  is_active: boolean;
  is_marked: boolean;
  target_all: boolean;
  paper_upload_enabled: boolean;
  access_password_hash: string | null;
  created_at: Date | string;
  updated_at: Date | string;
  created_by: string | null;
  topic_ids: string[] | null;
  student_ids: string[] | null;
  question_kinds: string[] | null;
  difficulty_mode: string | null;
  question_types: string[] | null;
  assignment_type: string | null;
  max_attempts: number | null;
  instruction_file_path: string | null;
  instruction_file_title: string | null;
  instruction_file_mime_type: string | null;
  instruction_file_size_bytes: number | null;
}

export const SELECT_ASSIGNMENT = `
  select a.id, a.title, a.description, a.class_id, a.midterm_id, a.student_id,
         a.subject_id, a.chapter_id, a.question_count, a.due_at, a.is_active,
         a.is_marked, a.target_all, a.paper_upload_enabled, a.access_password_hash,
         a.created_at, a.updated_at, a.created_by, a.question_kinds,
         a.difficulty_mode, a.question_types, a.assignment_type, a.max_attempts,
         a.instruction_file_path, a.instruction_file_title,
         a.instruction_file_mime_type, a.instruction_file_size_bytes,
         (select coalesce(json_agg(t.topic_id order by t.topic_id), '[]'::json)
            from public.quiz_assignment_topics t where t.assignment_id = a.id) as topic_ids,
         (select coalesce(json_agg(s.student_id order by s.student_id), '[]'::json)
            from public.quiz_assignment_students s where s.assignment_id = a.id) as student_ids
  from public.quiz_assignments a`;

export function toKinds(value: unknown): QuestionKindValue[] {
  const kinds = normalizeQuestionKinds(value);
  return kinds.length > 0 ? kinds : ['mcq'];
}

export function toMode(value: unknown): DifficultyModeValue {
  return normalizeDifficultyMode(value) ?? 'mixed';
}

/** All styles is an explicit non-empty array so migration 0020's check passes. */
export function toTypes(value: unknown): string[] {
  const types = normalizeQuestionTypes(value);
  return types.length > 0 ? types : [...ALL_QUESTION_TYPES];
}

/** Legacy rows (and anything unknown) are quizzes, the historic default. */
export function toAssignmentType(value: unknown): AssignmentType {
  return value === 'file_assignment' ? 'file_assignment' : 'quiz';
}

function iso(value: Date | string | null): string | null {
  return value === null ? null : new Date(value).toISOString();
}

/** Timestamps the schema requires, so callers get a string back. */
function isoRequired(value: Date | string): string {
  return new Date(value).toISOString();
}

export function toAssignment(row: AssignmentRow): QuizAssignment {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    classId: row.class_id,
    midtermId: row.midterm_id,
    studentId: row.student_id,
    subjectId: row.subject_id,
    chapterId: row.chapter_id,
    topicIds: row.topic_ids ?? [],
    questionCount: row.question_count,
    dueAt: iso(row.due_at),
    isActive: row.is_active,
    createdAt: isoRequired(row.created_at),
    updatedAt: isoRequired(row.updated_at),
    createdBy: row.created_by,
    questionKinds: toKinds(row.question_kinds),
    difficultyMode: toMode(row.difficulty_mode),
    types: toTypes(row.question_types),
    isMarked: row.is_marked,
    targetAll: row.target_all,
    studentIds: row.student_ids ?? [],
    paperUploadEnabled: row.paper_upload_enabled,
    assignmentType: toAssignmentType(row.assignment_type),
    maxAttempts: row.max_attempts ?? null,
    instructionFilePath: row.instruction_file_path ?? null,
    instructionFileTitle: row.instruction_file_title ?? '',
    instructionFileMimeType: row.instruction_file_mime_type ?? null,
    instructionFileSizeBytes: row.instruction_file_size_bytes ?? null,
    accessPasswordHash: row.access_password_hash ?? null,
    requiresPassword: Boolean(row.access_password_hash),
  } as QuizAssignment;
}

export function toRow(assignment: QuizAssignment): Record<string, unknown> {
  const source = assignment as unknown as Record<string, unknown>;
  return {
    id: assignment.id,
    title: assignment.title,
    description: assignment.description,
    class_id: assignment.classId,
    midterm_id: assignment.midtermId,
    student_id: assignment.studentId,
    subject_id: assignment.subjectId,
    chapter_id: assignment.chapterId,
    question_count: assignment.questionCount,
    due_at: assignment.dueAt,
    is_active: assignment.isActive,
    is_marked: assignment.isMarked,
    target_all: assignment.targetAll,
    paper_upload_enabled: assignment.paperUploadEnabled,
    assignment_type: toAssignmentType(source.assignmentType),
    max_attempts:
      toAssignmentType(source.assignmentType) === 'quiz'
        ? ((assignment.maxAttempts as number | null | undefined) ?? null)
        : null,
    instruction_file_path: assignment.instructionFilePath ?? null,
    instruction_file_title: assignment.instructionFileTitle ?? '',
    instruction_file_mime_type: assignment.instructionFileMimeType ?? null,
    instruction_file_size_bytes: assignment.instructionFileSizeBytes ?? null,
    access_password_hash: assignment.accessPasswordHash ?? null,
    created_at: assignment.createdAt,
    updated_at: assignment.updatedAt,
    created_by: assignment.createdBy,
    question_kinds: toKinds(source.questionKinds),
    difficulty_mode: toMode(source.difficultyMode),
    question_types: toTypes(source.types),
  };
}

export const UPSERT_ASSIGNMENTS = `
  insert into public.quiz_assignments (
    id, title, description, class_id, midterm_id, student_id, subject_id,
    chapter_id, question_count, due_at, is_active, is_marked, target_all,
    paper_upload_enabled, access_password_hash, created_at, updated_at,
    created_by, question_kinds, difficulty_mode, question_types,
    assignment_type, max_attempts, instruction_file_path,
    instruction_file_title, instruction_file_mime_type, instruction_file_size_bytes
  )
  select id, title, description, class_id, midterm_id, student_id, subject_id,
         chapter_id, question_count, due_at, is_active, is_marked, target_all,
         paper_upload_enabled, access_password_hash, created_at, updated_at,
         created_by, question_kinds, difficulty_mode, question_types,
         assignment_type, max_attempts, instruction_file_path,
         instruction_file_title, instruction_file_mime_type, instruction_file_size_bytes
  from jsonb_to_recordset($1::jsonb) as x(
    id uuid, title text, description text, class_id uuid, midterm_id uuid,
    student_id uuid, subject_id uuid, chapter_id uuid, question_count integer,
    due_at timestamptz, is_active boolean, is_marked boolean, target_all boolean,
    paper_upload_enabled boolean, access_password_hash text, created_at timestamptz,
    updated_at timestamptz, created_by uuid, question_kinds text[],
    difficulty_mode text, question_types text[],
    assignment_type text, max_attempts integer, instruction_file_path text,
    instruction_file_title text, instruction_file_mime_type text,
    instruction_file_size_bytes integer
  )
  on conflict (id) do update set
    title = excluded.title,
    description = excluded.description,
    class_id = excluded.class_id,
    midterm_id = excluded.midterm_id,
    student_id = excluded.student_id,
    subject_id = excluded.subject_id,
    chapter_id = excluded.chapter_id,
    question_count = excluded.question_count,
    due_at = excluded.due_at,
    is_active = excluded.is_active,
    is_marked = excluded.is_marked,
    target_all = excluded.target_all,
    paper_upload_enabled = excluded.paper_upload_enabled,
    access_password_hash = excluded.access_password_hash,
    updated_at = excluded.updated_at,
    created_by = excluded.created_by,
    question_kinds = excluded.question_kinds,
    difficulty_mode = excluded.difficulty_mode,
    question_types = excluded.question_types,
    assignment_type = excluded.assignment_type,
    max_attempts = excluded.max_attempts,
    instruction_file_path = excluded.instruction_file_path,
    instruction_file_title = excluded.instruction_file_title,
    instruction_file_mime_type = excluded.instruction_file_mime_type,
    instruction_file_size_bytes = excluded.instruction_file_size_bytes`;

export async function pruneStudents(
  client: PoolClient,
  assignmentIds: Id[],
  payload: unknown[],
): Promise<void> {
  // assignmentIds is passed separately from the desired rows so clearing the
  // last target still prunes the old rows (an empty payload has no ids).
  await client.query(
    `delete from public.quiz_assignment_students s
     where s.assignment_id = any($1::uuid[])
       and not exists (
         select 1 from jsonb_to_recordset($2::jsonb) as d(assignment_id uuid, student_id uuid)
         where d.assignment_id = s.assignment_id and d.student_id = s.student_id
       )`,
    [assignmentIds, JSON.stringify(payload)],
  );
}

export async function pruneTopics(client: PoolClient, payload: unknown[]): Promise<void> {
  const syncedIds = [...new Set(payload.map((row) => (row as { id: Id }).id))];
  await client.query(
    `delete from public.quiz_assignment_topics t
     where t.assignment_id = any($1::uuid[])
       and not exists (
         select 1 from jsonb_to_recordset($2::jsonb) as d(assignment_id uuid, topic_id uuid)
         where d.assignment_id = t.assignment_id and d.topic_id = t.topic_id
       )`,
    [syncedIds, JSON.stringify(payload)],
  );
}
