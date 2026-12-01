import { BadRequestError, NotFoundError } from 'app-domain';
import {
  canonicalText,
  QUESTION_TYPES,
  type CatalogChapter,
  type CatalogQuestion,
  type CatalogTopic,
  type ChapterContent,
  type ClassRoom,
  type QuestionTypeValue,
  type Semester,
  type Subject,
  type SubjectTree,
} from 'app-shared';
import { fetchAllPages, MAX_LIST_ROWS } from '../../../lib/pagination';
import { getSupabaseAdmin } from '../../../lib/supabase';
import { failOnDbError } from '../../../lib/supabase-errors';
import {
  normalizeDifficultyMode,
  normalizeQuestionKind,
  normalizeQuestionKinds,
  nullableText,
  type QuestionKindValue,
  questionKindFilterValues,
} from './question-kind';

interface SemesterRow {
  id: string;
  code: string;
  name: string;
  starts_on: string | null;
  ends_on: string | null;
  is_active: boolean;
}

interface ClassRow {
  id: string;
  code: string;
  name: string;
  semester_id: string;
  is_active: boolean;
}

interface SubjectRow {
  id: string;
  slug: string;
  name: string;
  description: string;
  is_active: boolean;
}

interface ChapterRow {
  id: string;
  subject_id: string;
  title: string;
  description: string;
  position: number;
  weight_percent: string | number;
}

interface TopicRow {
  id: string;
  chapter_id: string;
  title: string;
  description: string;
  position: number;
  weight_percent: string | number;
}

interface QuestionRow {
  id: string;
  subject_id: string;
  chapter_id: string;
  topic_id: string;
  prompt: string;
  concept: string;
  difficulty: CatalogQuestion['difficulty'];
  type: CatalogQuestion['type'];
  options: string[] | null;
  correct_option: number | null;
  position: number;
  // Optional because databases predating migration 0018 do not have them.
  question_kind?: string | null;
  expected_answer?: string | null;
  answer_hint?: string | null;
}

interface ContentRow {
  id: string;
  chapter_id: string;
  title: string;
  kind: ChapterContent['kind'];
  storage_path: string | null;
  url: string | null;
  mime_type: string | null;
  size_bytes: number | string | null;
  uploaded_by: string | null;
  created_at: string;
}

const SEMESTER_COLUMNS = 'id, code, name, starts_on, ends_on, is_active';
const CLASS_COLUMNS = 'id, code, name, semester_id, is_active';
const SUBJECT_COLUMNS = 'id, slug, name, description, is_active';
const CHAPTER_COLUMNS = 'id, subject_id, title, description, position, weight_percent';
const TOPIC_COLUMNS = 'id, chapter_id, title, description, position, weight_percent';
const QUESTION_COLUMNS =
  'id, subject_id, chapter_id, topic_id, prompt, concept, difficulty, type, options, correct_option, position';
const QUESTION_COLUMNS_EXTENDED =
  `${QUESTION_COLUMNS}, question_kind, expected_answer, answer_hint`;
const CONTENT_COLUMNS =
  'id, chapter_id, title, kind, storage_path, url, mime_type, size_bytes, uploaded_by, created_at';

function num(value: string | number | null | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Question-style normalizers. `type` is a stable base column, so unlike answer
 * kinds these values can always be filtered in SQL. Unknown values are ignored
 * rather than narrowing a bank unexpectedly.
 */
/** Migration 0020 backfills legacy assignments with all five canonical styles. */
export const ALL_QUESTION_TYPES: readonly QuestionTypeValue[] = QUESTION_TYPES;

const QUESTION_TYPE_ALIASES: Record<QuestionTypeValue, readonly string[]> = {
  conceptual: ['conceptual', 'concept'],
  scenario: ['scenario', 'scenario_based'],
  application: ['application', 'applied'],
  analytical: ['analytical', 'analysis'],
  direct: ['direct', 'diect'],
};

const QUESTION_TYPE_LOOKUP = new Map<string, QuestionTypeValue>(
  ALL_QUESTION_TYPES.flatMap((type) =>
    QUESTION_TYPE_ALIASES[type].map((alias) => [alias, type] as const),
  ),
);

function typeKey(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const key = value
    .trim()
    .toLowerCase()
    .replace(/[\s\-/]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  return key || null;
}

/** Single canonical style, or null for an absent/unknown value. */
export function normalizeQuestionType(value: unknown): QuestionTypeValue | null {
  const key = typeKey(value);
  return key ? QUESTION_TYPE_LOOKUP.get(key) ?? null : null;
}

function typeValues(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') return value.split(',');
  return [];
}

/** Deduped canonical styles; also accepts CSV strings from query/body fallbacks. */
export function normalizeQuestionTypes(value: unknown): QuestionTypeValue[] {
  const types = new Set<QuestionTypeValue>();
  for (const item of typeValues(value)) {
    const type = normalizeQuestionType(item);
    if (type) types.add(type);
  }
  return [...types];
}

/** PostgREST `in` values: canonical styles plus legacy spellings. */
export function questionTypeFilterValues(value: unknown): string[] {
  const values = new Set<string>();
  for (const item of typeValues(value)) {
    const type = normalizeQuestionType(item);
    if (!type) continue;
    values.add(type);
    for (const alias of QUESTION_TYPE_ALIASES[type]) values.add(alias);
  }
  return [...values].slice(0, 30);
}

/** Migration 0018 columns are optional at runtime so old databases still work. */
let questionExtrasSupported: boolean | null = null;

async function hasQuestionExtras(): Promise<boolean> {
  if (questionExtrasSupported !== null) return questionExtrasSupported;
  try {
    const { error } = await getSupabaseAdmin()
      .from('questions')
      .select('question_kind, expected_answer, answer_hint')
      .limit(1);
    questionExtrasSupported = !error;
  } catch {
    questionExtrasSupported = false;
  }
  if (!questionExtrasSupported) {
    console.warn('[catalog] question answer-kind columns unavailable; using mcq defaults.');
  }
  return questionExtrasSupported;
}

async function questionColumns(): Promise<string> {
  return (await hasQuestionExtras()) ? QUESTION_COLUMNS_EXTENDED : QUESTION_COLUMNS;
}

/** Only send answer-kind columns that exist and were actually supplied. */
async function withQuestionExtras(
  input: object,
  row: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  if (!(await hasQuestionExtras())) return row;
  const source = input as unknown as Record<string, unknown>;
  if (source.questionKind !== undefined) row.question_kind = normalizeQuestionKind(source.questionKind);
  if (source.expectedAnswer !== undefined) row.expected_answer = nullableText(source.expectedAnswer);
  if (source.answerHint !== undefined) row.answer_hint = nullableText(source.answerHint);
  return row;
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

function toClass(row: ClassRow): ClassRoom {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    semesterId: row.semester_id,
    isActive: row.is_active,
  };
}

function toSubject(row: SubjectRow): Subject {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    isActive: row.is_active,
  };
}

function toChapter(row: ChapterRow): CatalogChapter {
  return {
    id: row.id,
    subjectId: row.subject_id,
    title: row.title,
    description: row.description,
    position: row.position,
    weightPercent: num(row.weight_percent),
  };
}

function toTopic(row: TopicRow): CatalogTopic {
  return {
    id: row.id,
    chapterId: row.chapter_id,
    title: row.title,
    description: row.description,
    position: row.position,
    weightPercent: num(row.weight_percent),
  };
}

function toQuestion(row: QuestionRow): CatalogQuestion {
  // `type` remains the conceptual style; `questionKind` is the answer format.
  // The cast keeps this compatible with shared DTOs before and after the new
  // fields were introduced.
  return {
    id: row.id,
    subjectId: row.subject_id,
    chapterId: row.chapter_id,
    topicId: row.topic_id,
    prompt: row.prompt,
    concept: row.concept,
    difficulty: row.difficulty,
    type: row.type,
    options: Array.isArray(row.options) ? row.options : [],
    correctOption: num(row.correct_option),
    position: row.position,
    questionKind: normalizeQuestionKind(row.question_kind),
    expectedAnswer: row.expected_answer ?? null,
    answerHint: row.answer_hint ?? null,
  } as CatalogQuestion;
}

function toContent(row: ContentRow): ChapterContent & { storagePath: string | null; uploadedBy: string | null } {
  const isImage = row.kind === 'link' && Boolean(row.mime_type?.startsWith('image/'));
  // ZIPs are stored under the DB's `pdf` kind; mime_type identifies them again.
  const isZip = row.kind === 'pdf' && row.mime_type === 'application/zip';
  return {
    id: row.id,
    chapterId: row.chapter_id,
    title: row.title,
    kind: isZip ? 'zip' : isImage ? 'image' : row.kind,
    storagePath: row.storage_path,
    url: row.url,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes === null ? null : num(row.size_bytes),
    uploadedBy: row.uploaded_by,
    createdAt: row.created_at,
  };
}

/** Question writes accept the DTO's nullable/optional answer fields. */
export interface QuestionWriteInput {
  subjectId: string;
  chapterId: string;
  topicId: string;
  prompt: string;
  concept: string;
  difficulty: CatalogQuestion['difficulty'];
  type: CatalogQuestion['type'];
  questionKind?: unknown;
  expectedAnswer?: string | null;
  answerHint?: string | null;
  options?: string[] | null;
  correctOption?: number | null;
  position: number;
}

export type QuestionUpdateInput = Partial<Omit<QuestionWriteInput, 'subjectId'>>;

/** Stats rows returned by `catalog_question_stats` (with the 0018 grouping). */
export interface CatalogQuestionStatRow {
  topicId: string;
  difficulty: string;
  type: string;
  questionKind: QuestionKindValue;
  count: number;
}

/** Bounded question reads; new filters are optional and schema-guarded. */
export interface QuestionListScope {
  subjectId?: string;
  /** Server-derived subjects for students; never supplied by the request. */
  subjectIds?: readonly string[];
  /** Server-derived chapters (class + current midterm); never caller-supplied. */
  chapterIds?: readonly string[];
  chapterId?: string;
  topicId?: string;
  questionKinds?: readonly string[];
  /** Question styles (CSV string or array); absent/empty means all styles. */
  types?: readonly string[] | string;
  difficultyMode?: string;
  limit?: number;
  offset?: number;
  includeTotal?: boolean;
}

/** Reads degrade to empty lists before migration 0004 is applied. */
async function softRead<T>(load: () => Promise<T[]>, label: string): Promise<T[]> {
  try {
    return await load();
  } catch (error) {
    console.warn(`[catalog] could not read ${label}:`, error instanceof Error ? error.message : error);
    return [];
  }
}

interface ImportQuestionExtraPatch {
  prompt: string;
  patch: Record<string, unknown>;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/**
 * Fallback source for databases where the 0018 columns exist but the
 * transactional importer wrapper was not deployed. Values are read straight
 * from the shared ImportQuestionSchema payload; the RPC ignores unknown keys.
 */
function collectImportQuestionExtras(payload: unknown): ImportQuestionExtraPatch[] {
  const root = asRecord(payload);
  const chapters = root?.chapters;
  if (!Array.isArray(chapters)) return [];
  const extras: ImportQuestionExtraPatch[] = [];
  for (const chapter of chapters) {
    const topics = asRecord(chapter)?.topics;
    if (!Array.isArray(topics)) continue;
    for (const topic of topics) {
      const questions = asRecord(topic)?.questions;
      if (!Array.isArray(questions)) continue;
      for (const question of questions) {
        const source = asRecord(question);
        if (!source) continue;
        const prompt = typeof source.prompt === 'string' ? canonicalText(source.prompt) : '';
        const patch: Record<string, unknown> = {};
        if (source.questionKind !== undefined) {
          patch.question_kind = normalizeQuestionKind(source.questionKind);
        }
        if (source.expectedAnswer !== undefined) {
          patch.expected_answer = nullableText(source.expectedAnswer);
        }
        if (source.answerHint !== undefined) {
          patch.answer_hint = nullableText(source.answerHint);
        }
        if (prompt && Object.keys(patch).length > 0) extras.push({ prompt, patch });
      }
    }
  }
  return extras;
}

async function resolveImportSubjectId(payload: unknown): Promise<string | null> {
  const root = asRecord(payload);
  if (!root) return null;
  if (typeof root.subjectId === 'string' && root.subjectId) return root.subjectId;
  const subject = asRecord(root.subject);
  if (!subject) return null;
  if (typeof subject.id === 'string' && subject.id) return subject.id;
  if (typeof subject.slug === 'string' && subject.slug) {
    const { data, error } = await getSupabaseAdmin()
      .from('subjects')
      .select('id')
      .eq('slug', subject.slug)
      .maybeSingle<{ id: string }>();
    failOnDbError(error, 'Could not resolve the imported subject.');
    return data?.id ?? null;
  }
  return null;
}

export class CatalogRepository {
  listSemesters(): Promise<Semester[]> {
    return softRead(async () => {
      const { data, error } = await getSupabaseAdmin()
        .from('semesters')
        .select(SEMESTER_COLUMNS)
        .order('starts_on', { ascending: false })
        .returns<SemesterRow[]>();
      failOnDbError(error, 'Could not load semesters.');
      return (data ?? []).map(toSemester);
    }, 'semesters');
  }

  async createSemester(input: {
    code: string;
    name: string;
    startsOn?: string;
    endsOn?: string;
  }): Promise<Semester> {
    const { data, error } = await getSupabaseAdmin()
      .from('semesters')
      .insert({
        code: input.code,
        name: input.name,
        starts_on: input.startsOn ?? null,
        ends_on: input.endsOn ?? null,
      })
      .select(SEMESTER_COLUMNS)
      .single<SemesterRow>();
    failOnDbError(error, 'Could not create the semester.');
    return toSemester(data!);
  }

  async updateSemester(id: string, input: Partial<{
    code: string;
    name: string;
    startsOn?: string | null;
    endsOn?: string | null;
    isActive: boolean;
  }>): Promise<Semester> {
    const patch: Record<string, unknown> = {};
    if (input.code !== undefined) patch.code = input.code;
    if (input.name !== undefined) patch.name = input.name;
    if (input.startsOn !== undefined) patch.starts_on = input.startsOn || null;
    if (input.endsOn !== undefined) patch.ends_on = input.endsOn || null;
    if (input.isActive !== undefined) patch.is_active = input.isActive;
    const { data, error } = await getSupabaseAdmin()
      .from('semesters')
      .update(patch)
      .eq('id', id)
      .select(SEMESTER_COLUMNS)
      .single<SemesterRow>();
    failOnDbError(error, 'Could not update the semester.');
    return toSemester(data!);
  }

  async deleteSemester(id: string): Promise<void> {
    const { error } = await getSupabaseAdmin().from('semesters').delete().eq('id', id);
    failOnDbError(error, 'Could not delete the semester.');
  }

  listClasses(semesterId?: string): Promise<ClassRoom[]> {
    return softRead(async () => {
      let query = getSupabaseAdmin().from('classes').select(CLASS_COLUMNS);
      if (semesterId) query = query.eq('semester_id', semesterId);
      const { data, error } = await query.order('code').returns<ClassRow[]>();
      failOnDbError(error, 'Could not load classes.');
      return (data ?? []).map(toClass);
    }, 'classes');
  }

  async createClass(input: { code: string; name: string; semesterId: string }): Promise<ClassRoom> {
    const { data, error } = await getSupabaseAdmin()
      .from('classes')
      .insert({ code: input.code, name: input.name, semester_id: input.semesterId })
      .select(CLASS_COLUMNS)
      .single<ClassRow>();
    failOnDbError(error, 'Could not create the class.');
    return toClass(data!);
  }

  async updateClass(id: string, input: Partial<{
    code: string;
    name: string;
    semesterId: string;
    isActive: boolean;
  }>): Promise<ClassRoom> {
    const patch: Record<string, unknown> = {};
    if (input.code !== undefined) patch.code = input.code;
    if (input.name !== undefined) patch.name = input.name;
    if (input.semesterId !== undefined) patch.semester_id = input.semesterId;
    if (input.isActive !== undefined) patch.is_active = input.isActive;
    const { data, error } = await getSupabaseAdmin()
      .from('classes')
      .update(patch)
      .eq('id', id)
      .select(CLASS_COLUMNS)
      .single<ClassRow>();
    failOnDbError(error, 'Could not update the class.');
    return toClass(data!);
  }

  async deleteClass(id: string): Promise<void> {
    const { error } = await getSupabaseAdmin().from('classes').delete().eq('id', id);
    failOnDbError(error, 'Could not delete the class.');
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

  listSubjects(classId?: string): Promise<Subject[]> {
    return softRead(async () => {
      if (classId) {
        const { data, error } = await getSupabaseAdmin()
          .from('class_subjects')
          .select(`subjects ( ${SUBJECT_COLUMNS} )`)
          .eq('class_id', classId)
          .returns<Array<{ subjects: SubjectRow | null }>>();
        failOnDbError(error, 'Could not load class subjects.');
        return (data ?? []).flatMap((row) => (row.subjects ? [toSubject(row.subjects)] : []));
      }
      const { data, error } = await getSupabaseAdmin()
        .from('subjects')
        .select(SUBJECT_COLUMNS)
        .order('name')
        .returns<SubjectRow[]>();
      failOnDbError(error, 'Could not load subjects.');
      return (data ?? []).map(toSubject);
    }, 'subjects');
  }

  async findSubject(subjectId: string): Promise<Subject | null> {
    const { data, error } = await getSupabaseAdmin()
      .from('subjects')
      .select(SUBJECT_COLUMNS)
      .eq('id', subjectId)
      .maybeSingle<SubjectRow>();
    failOnDbError(error, 'Could not load the subject.');
    return data ? toSubject(data) : null;
  }

  async findChapter(chapterId: string): Promise<CatalogChapter | null> {
    const { data, error } = await getSupabaseAdmin()
      .from('chapters')
      .select(CHAPTER_COLUMNS)
      .eq('id', chapterId)
      .maybeSingle<ChapterRow>();
    failOnDbError(error, 'Could not load the chapter.');
    return data ? toChapter(data) : null;
  }

  async isSubjectAssigned(classId: string, subjectId: string): Promise<boolean> {
    const { data, error } = await getSupabaseAdmin()
      .from('class_subjects')
      .select('class_id')
      .eq('class_id', classId)
      .eq('subject_id', subjectId)
      .maybeSingle<{ class_id: string }>();
    failOnDbError(error, 'Could not check the class subject assignment.');
    return Boolean(data);
  }

  async listUserNames(): Promise<Array<{ id: string; fullName: string }>> {
    const { data, error } = await getSupabaseAdmin()
      .from('profiles')
      .select('id, full_name')
      .returns<Array<{ id: string; full_name: string }>>();
    failOnDbError(error, 'Could not load user names.');
    return (data ?? []).map((row) => ({ id: row.id, fullName: row.full_name }));
  }

  async findUserClass(userId: string): Promise<{ classId: string | null; semesterId: string | null }> {
    const { data, error } = await getSupabaseAdmin()
      .from('profiles')
      .select('class_id, semester_id')
      .eq('id', userId)
      .maybeSingle<{ class_id: string | null; semester_id: string | null }>();
    failOnDbError(error, 'Could not load the user classroom.');
    return { classId: data?.class_id ?? null, semesterId: data?.semester_id ?? null };
  }

  async createSubject(input: { slug: string; name: string; description: string }): Promise<Subject> {
    const { data, error } = await getSupabaseAdmin()
      .from('subjects')
      .insert(input)
      .select(SUBJECT_COLUMNS)
      .single<SubjectRow>();
    failOnDbError(error, 'Could not create the subject.');
    return toSubject(data!);
  }

  async updateSubject(id: string, input: Partial<{
    slug: string;
    name: string;
    description: string;
    isActive: boolean;
  }>): Promise<Subject> {
    const { data, error } = await getSupabaseAdmin()
      .from('subjects')
      .update(input)
      .eq('id', id)
      .select(SUBJECT_COLUMNS)
      .single<SubjectRow>();
    failOnDbError(error, 'Could not update the subject.');
    return toSubject(data!);
  }

  async deleteSubject(id: string): Promise<void> {
    const { error } = await getSupabaseAdmin().from('subjects').delete().eq('id', id);
    failOnDbError(error, 'Could not delete the subject.');
  }

  async assignSubject(classId: string, subjectId: string): Promise<void> {
    const { error } = await getSupabaseAdmin()
      .from('class_subjects')
      .upsert({ class_id: classId, subject_id: subjectId }, { onConflict: 'class_id,subject_id' });
    failOnDbError(error, 'Could not assign the subject.');
  }

  async unassignSubject(classId: string, subjectId: string): Promise<void> {
    const { error } = await getSupabaseAdmin()
      .from('class_subjects')
      .delete()
      .eq('class_id', classId)
      .eq('subject_id', subjectId);
    failOnDbError(error, 'Could not remove the subject assignment.');
  }

  listChapters(subjectId: string, limit = 1_000, offset = 0): Promise<CatalogChapter[]> {
    return softRead(async () => {
      // A single PostgREST response can silently stop at 1000 rows, so request
      // bounded pages and honour both the requested window and the hard cap.
      const rows = await fetchAllPages<ChapterRow>(
        async (pageOffset, pageLimit) => {
          const { data, error } = await getSupabaseAdmin()
            .from('chapters')
            .select(CHAPTER_COLUMNS)
            .eq('subject_id', subjectId)
            .order('position')
            .order('id')
            .range(offset + pageOffset, offset + pageOffset + pageLimit - 1)
            .returns<ChapterRow[]>();
          failOnDbError(error, 'Could not load chapters.');
          return data ?? [];
        },
        Math.min(limit, MAX_LIST_ROWS),
      );
      return rows.map(toChapter);
    }, 'chapters');
  }

  /** Student reads: chapters limited to server-derived subject ids. */
  listChaptersInSubjects(
    subjectIds: readonly string[],
    limit = 1_000,
    offset = 0,
  ): Promise<CatalogChapter[]> {
    const ids = [...new Set(subjectIds)];
    if (ids.length === 0) return Promise.resolve([]);
    return softRead(async () => {
      const rows = await fetchAllPages<ChapterRow>(
        async (pageOffset, pageLimit) => {
          const { data, error } = await getSupabaseAdmin()
            .from('chapters')
            .select(CHAPTER_COLUMNS)
            .in('subject_id', ids)
            .order('position')
            .order('id')
            .range(offset + pageOffset, offset + pageOffset + pageLimit - 1)
            .returns<ChapterRow[]>();
          failOnDbError(error, 'Could not load chapters.');
          return data ?? [];
        },
        Math.min(limit, MAX_LIST_ROWS),
      );
      return rows.map(toChapter);
    }, 'chapters');
  }

  listAllChapters(limit = 1_000, offset = 0): Promise<CatalogChapter[]> {
    return softRead(async () => {
      const rows = await fetchAllPages<ChapterRow>(
        async (pageOffset, pageLimit) => {
          const { data, error } = await getSupabaseAdmin()
            .from('chapters')
            .select(CHAPTER_COLUMNS)
            .order('position')
            .order('id')
            .range(offset + pageOffset, offset + pageOffset + pageLimit - 1)
            .returns<ChapterRow[]>();
          failOnDbError(error, 'Could not load chapters.');
          return data ?? [];
        },
        Math.min(limit, MAX_LIST_ROWS),
      );
      return rows.map(toChapter);
    }, 'chapters');
  }

  async createChapter(input: {
    subjectId: string;
    title: string;
    description: string;
    position: number;
    weightPercent: number;
  }): Promise<CatalogChapter> {
    const { data, error } = await getSupabaseAdmin()
      .from('chapters')
      .insert({
        subject_id: input.subjectId,
        title: input.title,
        description: input.description,
        position: input.position,
        weight_percent: input.weightPercent,
      })
      .select(CHAPTER_COLUMNS)
      .single<ChapterRow>();
    failOnDbError(error, 'Could not create the chapter.');
    return toChapter(data!);
  }

  async updateChapter(id: string, input: Partial<{
    title: string;
    description: string;
    position: number;
    weightPercent: number;
  }>): Promise<CatalogChapter> {
    const patch: Record<string, unknown> = {};
    if (input.title !== undefined) patch.title = input.title;
    if (input.description !== undefined) patch.description = input.description;
    if (input.position !== undefined) patch.position = input.position;
    if (input.weightPercent !== undefined) patch.weight_percent = input.weightPercent;
    const { data, error } = await getSupabaseAdmin()
      .from('chapters')
      .update(patch)
      .eq('id', id)
      .select(CHAPTER_COLUMNS)
      .single<ChapterRow>();
    failOnDbError(error, 'Could not update the chapter.');
    return toChapter(data!);
  }

  async deleteChapter(id: string): Promise<void> {
    const { error } = await getSupabaseAdmin().from('chapters').delete().eq('id', id);
    failOnDbError(error, 'Could not delete the chapter.');
  }

  listTopics(
    chapterId?: string,
    subjectId?: string,
    limit = 1_000,
    offset = 0,
  ): Promise<CatalogTopic[]> {
    return softRead(async () => {
      // The subject scope must include chapters past the default 1000-row
      // window, otherwise their topics would be dropped entirely.
      const subjectChapterIds =
        subjectId && !chapterId
          ? (await this.listChapters(subjectId, MAX_LIST_ROWS)).map((chapter) => chapter.id)
          : null;
      if (subjectChapterIds?.length === 0) return [];

      const rows = await fetchAllPages<TopicRow>(
        async (pageOffset, pageLimit) => {
          let query = getSupabaseAdmin().from('topics').select(TOPIC_COLUMNS);
          if (chapterId) {
            query = query.eq('chapter_id', chapterId);
          } else if (subjectChapterIds) {
            query = query.in('chapter_id', subjectChapterIds);
          }
          const { data, error } = await query
            .order('position')
            .order('id')
            .range(offset + pageOffset, offset + pageOffset + pageLimit - 1)
            .returns<TopicRow[]>();
          failOnDbError(error, 'Could not load topics.');
          return data ?? [];
        },
        Math.min(limit, MAX_LIST_ROWS),
      );
      return rows.map(toTopic);
    }, 'topics');
  }

  /** Student reads: topics limited to server-derived chapter ids. */
  listTopicsInChapters(
    chapterIds: readonly string[],
    limit = 1_000,
    offset = 0,
  ): Promise<CatalogTopic[]> {
    const ids = [...new Set(chapterIds)];
    if (ids.length === 0) return Promise.resolve([]);
    return softRead(async () => {
      const rows = await fetchAllPages<TopicRow>(
        async (pageOffset, pageLimit) => {
          const { data, error } = await getSupabaseAdmin()
            .from('topics')
            .select(TOPIC_COLUMNS)
            .in('chapter_id', ids)
            .order('position')
            .order('id')
            .range(offset + pageOffset, offset + pageOffset + pageLimit - 1)
            .returns<TopicRow[]>();
          failOnDbError(error, 'Could not load topics.');
          return data ?? [];
        },
        Math.min(limit, MAX_LIST_ROWS),
      );
      return rows.map(toTopic);
    }, 'topics');
  }

  async createTopic(input: {
    chapterId: string;
    title: string;
    description: string;
    position: number;
    weightPercent: number;
  }): Promise<CatalogTopic> {
    const { data, error } = await getSupabaseAdmin()
      .from('topics')
      .insert({
        chapter_id: input.chapterId,
        title: input.title,
        description: input.description,
        position: input.position,
        weight_percent: input.weightPercent,
      })
      .select(TOPIC_COLUMNS)
      .single<TopicRow>();
    failOnDbError(error, 'Could not create the topic.');
    return toTopic(data!);
  }

  async updateTopic(id: string, input: Partial<{
    title: string;
    description: string;
    position: number;
    weightPercent: number;
  }>): Promise<CatalogTopic> {
    const patch: Record<string, unknown> = {};
    if (input.title !== undefined) patch.title = input.title;
    if (input.description !== undefined) patch.description = input.description;
    if (input.position !== undefined) patch.position = input.position;
    if (input.weightPercent !== undefined) patch.weight_percent = input.weightPercent;
    const { data, error } = await getSupabaseAdmin()
      .from('topics')
      .update(patch)
      .eq('id', id)
      .select(TOPIC_COLUMNS)
      .single<TopicRow>();
    failOnDbError(error, 'Could not update the topic.');
    return toTopic(data!);
  }

  async deleteTopic(id: string): Promise<void> {
    const { error } = await getSupabaseAdmin().from('topics').delete().eq('id', id);
    failOnDbError(error, 'Could not delete the topic.');
  }

  private async fetchQuestionPage(
    scope: QuestionListScope,
    offset: number,
    limit: number,
  ): Promise<{ rows: QuestionRow[]; count: number | null }> {
    let query = getSupabaseAdmin()
      .from('questions')
      .select(await questionColumns(), scope.includeTotal ? { count: 'exact' } : undefined);
    if (scope.subjectId) query = query.eq('subject_id', scope.subjectId);
    else if (scope.subjectIds) {
      const ids = [...new Set(scope.subjectIds)];
      if (ids.length === 0) return { rows: [], count: 0 };
      query = query.in('subject_id', ids);
    }
    if (scope.chapterIds) {
      const ids = [...new Set(scope.chapterIds)];
      if (ids.length === 0) return { rows: [], count: 0 };
      query = query.in('chapter_id', ids);
    }
    if (scope.chapterId) query = query.eq('chapter_id', scope.chapterId);
    if (scope.topicId) query = query.eq('topic_id', scope.topicId);
    // Safe optional filters: only add the predicates when a caller supplied
    // them, and only touch question_kind on databases that have the column.
    const kindValues = questionKindFilterValues(scope.questionKinds);
    if (kindValues.length > 0 && (await hasQuestionExtras())) {
      query = query.in('question_kind', kindValues);
    }
    const styleValues = questionTypeFilterValues(scope.types);
    if (styleValues.length > 0) query = query.in('type', styleValues);
    const mode = normalizeDifficultyMode(scope.difficultyMode);
    if (mode && mode !== 'mixed') query = query.eq('difficulty', mode);
    const { data, error, count } = await query
      .order('position')
      .order('id')
      .range(offset, offset + limit - 1)
      .returns<QuestionRow[]>();
    failOnDbError(error, 'Could not load questions.');
    return { rows: data ?? [], count };
  }

  async listQuestions(
    scope: QuestionListScope = {},
  ): Promise<CatalogQuestion[] | { items: CatalogQuestion[]; total: number; limit: number; offset: number }> {
    try {
      const offset = scope.offset ?? 0;
      const allowedKinds = normalizeQuestionKinds(scope.questionKinds);
      const allowedTypes = normalizeQuestionTypes(scope.types);
      // When a SQL filter could not be applied (answer kinds on a legacy
      // schema) PostgREST's count describes the unfiltered set, so ignore it.
      // `type` is a base column, so style filtering is always done in SQL.
      const sqlKindFilter =
        allowedKinds.length > 0 && questionKindFilterValues(scope.questionKinds).length > 0
          ? await hasQuestionExtras()
          : false;
      const sqlTypeFilter = allowedTypes.length > 0 && questionTypeFilterValues(scope.types).length > 0;
      const inMemoryOnlyFilter =
        (allowedKinds.length > 0 && !sqlKindFilter) || (allowedTypes.length > 0 && !sqlTypeFilter);
      // PostgREST/Supabase caps a single response at 1000 rows (db-max-rows).
      // Always page in small windows, including when an explicit limit is
      // supplied, so no caller can silently lose rows 1001+.
      const PAGE_SIZE = 500;
      const requestedLimit = scope.limit ?? Number.MAX_SAFE_INTEGER;
      const items: CatalogQuestion[] = [];
      let total = 0;
      let pageOffset = offset;
      while (items.length < requestedLimit) {
        const pageLimit = Math.min(PAGE_SIZE, requestedLimit - items.length);
        const { rows, count } = await this.fetchQuestionPage(scope, pageOffset, pageLimit);
        const mapped = rows.map(toQuestion).filter((question) => {
          const kind = question as { questionKind?: QuestionKindValue };
          const style = normalizeQuestionType(question.type);
          return (
            (allowedKinds.length === 0 ||
              allowedKinds.some((item) => item === normalizeQuestionKind(kind.questionKind))) &&
            (allowedTypes.length === 0 || (style !== null && allowedTypes.includes(style)))
          );
        });
        items.push(...mapped);
        if (count !== null && !inMemoryOnlyFilter) total = count;
        if (rows.length < pageLimit) break;
        if (scope.includeTotal && total > 0 && offset + items.length >= total) break;
        pageOffset += pageLimit;
      }
      // With no explicit limit every matching row is returned, so metadata
      // must not advertise the internal 500-row page size as the limit.
      const limit = scope.limit ?? items.length;
      if (scope.includeTotal) {
        // In-memory filtering on a legacy schema can only report the rows we
        // actually read; there is no trustworthy SQL count in that case.
        const effectiveTotal = inMemoryOnlyFilter ? items.length : total || items.length;
        return { items, total: effectiveTotal, limit, offset };
      }
      return items;
    } catch (error) {
      console.warn('[catalog] could not read questions:', error instanceof Error ? error.message : error);
      if (scope.includeTotal) return { items: [], total: 0, limit: scope.limit ?? 0, offset: scope.offset ?? 0 };
      return [];
    }
  }

  async deleteQuestions(scope: { subjectId?: string; chapterId?: string; topicId?: string }): Promise<number> {
    let query = getSupabaseAdmin().from('questions').delete({ count: 'exact' });
    if (scope.subjectId) query = query.eq('subject_id', scope.subjectId);
    if (scope.chapterId) query = query.eq('chapter_id', scope.chapterId);
    if (scope.topicId) query = query.eq('topic_id', scope.topicId);
    const { error, count } = await query;
    failOnDbError(error, 'Could not delete questions.');
    return count ?? 0;
  }

  async createQuestion(input: QuestionWriteInput): Promise<CatalogQuestion> {
    const row = await withQuestionExtras(input, {
      subject_id: input.subjectId,
      chapter_id: input.chapterId,
      topic_id: input.topicId,
      prompt: input.prompt,
      concept: input.concept,
      difficulty: input.difficulty,
      type: input.type,
      options: input.options ?? [],
      correct_option: input.correctOption ?? null,
      position: input.position,
    });
    const { data, error } = await getSupabaseAdmin()
      .from('questions')
      .insert(row)
      .select(await questionColumns())
      .single<QuestionRow>();
    failOnDbError(error, 'Could not create the question.');
    return toQuestion(data!);
  }

  async createQuestions(inputs: QuestionWriteInput[]): Promise<CatalogQuestion[]> {
    const rows = await Promise.all(
      inputs.map((input) =>
        withQuestionExtras(input, {
          subject_id: input.subjectId,
          chapter_id: input.chapterId,
          topic_id: input.topicId,
          prompt: input.prompt,
          concept: input.concept,
          difficulty: input.difficulty,
          type: input.type,
          options: input.options ?? [],
          correct_option: input.correctOption ?? null,
          position: input.position,
        }),
      ),
    );
    const { data, error } = await getSupabaseAdmin()
      .from('questions')
      .insert(rows)
      .select(await questionColumns())
      .returns<QuestionRow[]>();
    failOnDbError(error, 'Could not upload the questions.');
    return (data ?? []).map(toQuestion);
  }

  async updateQuestion(id: string, input: QuestionUpdateInput): Promise<CatalogQuestion> {
    const patch: Record<string, unknown> = {};
    const fields: Array<[keyof typeof input, string]> = [
      ['chapterId', 'chapter_id'],
      ['topicId', 'topic_id'],
      ['prompt', 'prompt'],
      ['concept', 'concept'],
      ['difficulty', 'difficulty'],
      ['type', 'type'],
      ['options', 'options'],
      ['correctOption', 'correct_option'],
      ['position', 'position'],
    ];
    for (const [key, column] of fields) {
      if (input[key] !== undefined) patch[column] = input[key];
    }
    await withQuestionExtras(input, patch);
    const { data, error } = await getSupabaseAdmin()
      .from('questions')
      .update(patch)
      .eq('id', id)
      .select(await questionColumns())
      .single<QuestionRow>();
    failOnDbError(error, 'Could not update the question.');
    return toQuestion(data!);
  }

  async findQuestion(id: string): Promise<CatalogQuestion | null> {
    const { data, error } = await getSupabaseAdmin()
      .from('questions')
      .select(await questionColumns())
      .eq('id', id)
      .maybeSingle<QuestionRow>();
    failOnDbError(error, 'Could not load the question.');
    return data ? toQuestion(data) : null;
  }

  async deleteQuestion(id: string): Promise<void> {
    const { error } = await getSupabaseAdmin().from('questions').delete().eq('id', id);
    failOnDbError(error, 'Could not delete the question.');
  }

  listContents(
    chapterId: string,
    allowedChapterIds?: readonly string[],
  ): Promise<Array<ChapterContent & { storagePath: string | null }>> {
    if (allowedChapterIds && !allowedChapterIds.includes(chapterId)) return Promise.resolve([]);
    return softRead(async () => {
      const { data, error } = await getSupabaseAdmin()
        .from('chapter_contents')
        .select(CONTENT_COLUMNS)
        .eq('chapter_id', chapterId)
        .order('created_at', { ascending: false })
        .returns<ContentRow[]>();
      failOnDbError(error, 'Could not load chapter content.');
      return (data ?? []).map(toContent);
    }, 'chapter contents');
  }

  async createContent(input: {
    chapterId: string;
    title: string;
    kind: ChapterContent['kind'];
    storagePath?: string | null;
    url?: string | null;
    mimeType?: string | null;
    sizeBytes?: number | null;
    uploadedBy?: string | null;
  }): Promise<ChapterContent> {
    const { data, error } = await getSupabaseAdmin()
      .from('chapter_contents')
      .insert({
        chapter_id: input.chapterId,
        title: input.title,
        // The DB check only allows pdf|link|note: images are stored as links
        // and ZIPs as pdfs, with mime_type marking them for re-mapping.
        kind:
          input.kind === 'image'
            ? 'link'
            : input.kind === 'zip'
              ? 'pdf'
              : input.kind,
        storage_path: input.storagePath ?? null,
        url: input.url ?? null,
        mime_type: input.mimeType ?? null,
        size_bytes: input.sizeBytes ?? null,
        uploaded_by: input.uploadedBy ?? null,
      })
      .select(CONTENT_COLUMNS)
      .single<ContentRow>();
    failOnDbError(error, 'Could not save chapter content.');
    return toContent(data!);
  }

  /**
   * `allowedChapterIds` is supplied only for student reads. Restricting the
   * query itself means an out-of-scope id is indistinguishable from a missing
   * one, even before the service checks the row.
   */
  async findContent(
    id: string,
    allowedChapterIds?: readonly string[],
  ): Promise<ChapterContent & { storagePath: string | null } | null> {
    const ids = allowedChapterIds ? [...new Set(allowedChapterIds)] : null;
    if (ids?.length === 0) return null;
    let query = getSupabaseAdmin()
      .from('chapter_contents')
      .select(CONTENT_COLUMNS)
      .eq('id', id);
    if (ids) query = query.in('chapter_id', ids);
    const { data, error } = await query.maybeSingle<ContentRow>();
    failOnDbError(error, 'Could not load chapter content.');
    return data ? toContent(data) : null;
  }

  async deleteContent(id: string): Promise<string | null> {
    const { data, error } = await getSupabaseAdmin()
      .from('chapter_contents')
      .delete()
      .eq('id', id)
      .select('storage_path')
      .maybeSingle<{ storage_path: string | null }>();
    failOnDbError(error, 'Could not delete chapter content.');
    return data?.storage_path ?? null;
  }

  /** Grouped bank statistics in one SQL call; null when the RPC is not deployed. */
  async getQuestionStats(subjectId: string): Promise<CatalogQuestionStatRow[] | null> {
    try {
      const { data, error } = await getSupabaseAdmin().rpc('catalog_question_stats', {
        p_subject_id: subjectId,
      });
      failOnDbError(error, 'Could not load bank statistics.');
      const rows = (data ?? []) as Array<{
        topic_id: string;
        difficulty: string;
        type: string;
        question_kind?: string | null;
        question_count: number | string;
      }>;
      return rows.map((row) => ({
        topicId: row.topic_id,
        difficulty: row.difficulty,
        type: row.type,
        // The RPC predates question_kind; absent values are legacy MCQs.
        questionKind: normalizeQuestionKind(row.question_kind),
        count: Number(row.question_count),
      }));
    } catch (error) {
      console.warn(
        '[catalog] question-stats RPC unavailable:',
        error instanceof Error ? error.message : error,
      );
      return null;
    }
  }

  /** Exact per-topic counts from SQL; null when the RPC is not deployed yet. */
  private async countQuestionsBySubject(subjectId: string): Promise<Map<string, number> | null> {
    try {
      const { data, error } = await getSupabaseAdmin().rpc('catalog_question_counts', {
        p_subject_id: subjectId,
      });
      failOnDbError(error, 'Could not count questions.');
      const rows = (data ?? []) as Array<{ topic_id: string; question_count: number | string }>;
      return new Map(rows.map((row) => [row.topic_id, Number(row.question_count)]));
    } catch (error) {
      console.warn(
        '[catalog] question-count RPC unavailable, using paged rows:',
        error instanceof Error ? error.message : error,
      );
      return null;
    }
  }

  private async countQuestionsFromRows(subjectId: string): Promise<Map<string, number>> {
    const result = await this.listQuestions({ subjectId });
    const rows = Array.isArray(result) ? result : result.items;
    const counts = new Map<string, number>();
    for (const question of rows) {
      counts.set(question.topicId, (counts.get(question.topicId) ?? 0) + 1);
    }
    return counts;
  }

  async getSubjectTree(subjectId: string): Promise<SubjectTree | null> {
    const subject = await this.findSubject(subjectId);
    if (!subject) return null;

    const chapters = await this.listChapters(subjectId);
    const chapterIds = chapters.map((chapter) => chapter.id);
    const [topics, contentRows, counts] = await Promise.all([
      this.listTopics(undefined, subjectId),
      softRead(async () => {
        if (chapterIds.length === 0) return [] as ContentRow[];
        const { data, error } = await getSupabaseAdmin()
          .from('chapter_contents')
          .select(CONTENT_COLUMNS)
          .in('chapter_id', chapterIds)
          .order('created_at', { ascending: false })
          .returns<ContentRow[]>();
        failOnDbError(error, 'Could not load chapter content.');
        return data ?? [];
      }, 'chapter contents'),
      this.countQuestionsBySubject(subjectId).then((counts) =>
        counts ?? this.countQuestionsFromRows(subjectId),
      ),
    ]);

    const contents = contentRows.map(toContent);
    const questionCounts = counts;

    return {
      subject,
      chapters: chapters.map((chapter) => ({
        ...chapter,
        topics: topics
          .filter((topic) => topic.chapterId === chapter.id)
          .map((topic) => ({ ...topic, questionCount: questionCounts.get(topic.id) ?? 0 })),
        contents: contents
          .filter((content) => content.chapterId === chapter.id)
          .map((content) => ({
            id: content.id,
            chapterId: content.chapterId,
            title: content.title,
            kind: content.kind,
            url: content.url,
            mimeType: content.mimeType,
            sizeBytes: content.sizeBytes,
            createdAt: content.createdAt,
          })),
      })),
    };
  }

  async setClassroom(userId: string, semesterId: string, classId: string): Promise<void> {
    const { error } = await getSupabaseAdmin()
      .from('profiles')
      .update({ semester_id: semesterId, class_id: classId })
      .eq('id', userId);
    failOnDbError(error, 'Could not save your class selection.');
  }

  /**
   * Idempotent fallback for partial/pre-0018 deployments: the columns exist
   * but the transactional RPC did not apply the payload's answer fields. On a
   * fully migrated database the RPC already wrote the same values, so only
   * rows that still differ are patched (no redundant double-write).
   */
  private async persistImportQuestionExtras(payload: unknown): Promise<void> {
    if (!(await hasQuestionExtras())) return;
    const extras = collectImportQuestionExtras(payload);
    if (extras.length === 0) return;
    const subjectId = await resolveImportSubjectId(payload);
    if (!subjectId) return;

    interface ImportRow {
      id: string;
      prompt: string;
      question_kind?: string | null;
      expected_answer?: string | null;
      answer_hint?: string | null;
    }

    const db = getSupabaseAdmin();
    const prompts = [...new Set(extras.map((entry) => entry.prompt))];
    const rowsById = new Map<string, ImportRow>();
    const idsByPrompt = new Map<string, string[]>();
    for (let i = 0; i < prompts.length; i += 100) {
      const { data, error } = await db
        .from('questions')
        .select('id, prompt, question_kind, expected_answer, answer_hint')
        .eq('subject_id', subjectId)
        .in('prompt', prompts.slice(i, i + 100))
        .returns<ImportRow[]>();
      failOnDbError(error, 'Could not resolve imported questions.');
      for (const row of data ?? []) {
        rowsById.set(row.id, row);
        const prompt = typeof row.prompt === 'string' ? canonicalText(row.prompt) : '';
        const ids = idsByPrompt.get(prompt) ?? [];
        if (!ids.includes(row.id)) ids.push(row.id);
        idsByPrompt.set(prompt, ids);
      }
    }

    const groups = new Map<string, { patch: Record<string, unknown>; ids: string[] }>();
    for (const entry of extras) {
      for (const id of idsByPrompt.get(entry.prompt) ?? []) {
        const row = rowsById.get(id);
        if (!row) continue;
        const patch: Record<string, unknown> = {};
        if (entry.patch.question_kind !== undefined) {
          const kind = normalizeQuestionKind(entry.patch.question_kind);
          if (normalizeQuestionKind(row.question_kind) !== kind) patch.question_kind = kind;
        }
        if (
          entry.patch.expected_answer !== undefined &&
          (row.expected_answer ?? null) !== entry.patch.expected_answer
        ) {
          patch.expected_answer = entry.patch.expected_answer;
        }
        if (
          entry.patch.answer_hint !== undefined &&
          (row.answer_hint ?? null) !== entry.patch.answer_hint
        ) {
          patch.answer_hint = entry.patch.answer_hint;
        }
        if (Object.keys(patch).length === 0) continue;
        const key = JSON.stringify(
          Object.entries(patch).sort(([left], [right]) => left.localeCompare(right)),
        );
        const group = groups.get(key) ?? { patch, ids: [] };
        if (!group.ids.includes(id)) group.ids.push(id);
        groups.set(key, group);
      }
    }
    for (const group of groups.values()) {
      for (let i = 0; i < group.ids.length; i += 100) {
        const { error } = await db
          .from('questions')
          .update(group.patch)
          .in('id', group.ids.slice(i, i + 100));
        failOnDbError(error, 'Could not save imported question answer fields.');
      }
    }
  }

  async importBulk(payload: unknown): Promise<Record<string, unknown>> {
    const { data, error } = await getSupabaseAdmin().rpc('import_catalog_bulk', { payload });
    failOnDbError(error, 'Could not import catalog data.');
    await this.persistImportQuestionExtras(payload);
    return (data ?? {}) as Record<string, unknown>;
  }
}

export class NotConfiguredError extends BadRequestError {
  constructor() {
    super('The catalog migrations have not been applied yet. Run supabase/migrations/0004_catalog_and_classes.sql first.');
  }
}

export function assertFound<T>(value: T | null, message = 'Resource not found.'): T {
  if (!value) throw new NotFoundError(message);
  return value;
}
