import type {
  CatalogChapter,
  CatalogQuestion,
  CatalogTopic,
  ChapterContent,
  ClassRoom,
  Semester,
  Subject,
  SubjectTree,
} from 'app-shared';
import { BadRequestError, NotFoundError } from 'app-domain';
import { fetchAllPages, MAX_LIST_ROWS } from '../../../lib/pagination';
import { getSupabaseAdmin } from '../../../lib/supabase';
import { failOnDbError } from '../../../lib/supabase-errors';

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
  options: string[];
  correct_option: number;
  position: number;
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
const CONTENT_COLUMNS =
  'id, chapter_id, title, kind, storage_path, url, mime_type, size_bytes, uploaded_by, created_at';

function num(value: string | number | null | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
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
  return {
    id: row.id,
    subjectId: row.subject_id,
    chapterId: row.chapter_id,
    topicId: row.topic_id,
    prompt: row.prompt,
    concept: row.concept,
    difficulty: row.difficulty,
    type: row.type,
    options: row.options,
    correctOption: row.correct_option,
    position: row.position,
  };
}

function toContent(row: ContentRow): ChapterContent & { storagePath: string | null; uploadedBy: string | null } {
  const isImage = row.kind === 'link' && Boolean(row.mime_type?.startsWith('image/'));
  return {
    id: row.id,
    chapterId: row.chapter_id,
    title: row.title,
    kind: isImage ? 'image' : row.kind,
    storagePath: row.storage_path,
    url: row.url,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes === null ? null : num(row.size_bytes),
    uploadedBy: row.uploaded_by,
    createdAt: row.created_at,
  };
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
    scope: {
      subjectId?: string;
      chapterId?: string;
      topicId?: string;
      includeTotal?: boolean;
    },
    offset: number,
    limit: number,
  ): Promise<{ rows: QuestionRow[]; count: number | null }> {
    let query = getSupabaseAdmin()
      .from('questions')
      .select(QUESTION_COLUMNS, scope.includeTotal ? { count: 'exact' } : undefined);
    if (scope.subjectId) query = query.eq('subject_id', scope.subjectId);
    if (scope.chapterId) query = query.eq('chapter_id', scope.chapterId);
    if (scope.topicId) query = query.eq('topic_id', scope.topicId);
    const { data, error, count } = await query
      .order('position')
      .order('id')
      .range(offset, offset + limit - 1)
      .returns<QuestionRow[]>();
    failOnDbError(error, 'Could not load questions.');
    return { rows: data ?? [], count };
  }

  async listQuestions(
    scope: {
      subjectId?: string;
      chapterId?: string;
      topicId?: string;
      limit?: number;
      offset?: number;
      includeTotal?: boolean;
    } = {},
  ): Promise<CatalogQuestion[] | { items: CatalogQuestion[]; total: number; limit: number; offset: number }> {
    try {
      const offset = scope.offset ?? 0;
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
        items.push(...rows.map(toQuestion));
        if (count !== null) total = count;
        if (rows.length < pageLimit) break;
        if (scope.includeTotal && total > 0 && offset + items.length >= total) break;
        pageOffset += pageLimit;
      }
      // With no explicit limit every matching row is returned, so metadata
      // must not advertise the internal 500-row page size as the limit.
      const limit = scope.limit ?? items.length;
      if (scope.includeTotal) return { items, total: total || items.length, limit, offset };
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

  async createQuestion(input: Omit<CatalogQuestion, 'id'>): Promise<CatalogQuestion> {
    const { data, error } = await getSupabaseAdmin()
      .from('questions')
      .insert({
        subject_id: input.subjectId,
        chapter_id: input.chapterId,
        topic_id: input.topicId,
        prompt: input.prompt,
        concept: input.concept,
        difficulty: input.difficulty,
        type: input.type,
        options: input.options,
        correct_option: input.correctOption,
        position: input.position,
      })
      .select(QUESTION_COLUMNS)
      .single<QuestionRow>();
    failOnDbError(error, 'Could not create the question.');
    return toQuestion(data!);
  }

  async createQuestions(inputs: Array<Omit<CatalogQuestion, 'id'>>): Promise<CatalogQuestion[]> {
    const rows = inputs.map((input) => ({
      subject_id: input.subjectId,
      chapter_id: input.chapterId,
      topic_id: input.topicId,
      prompt: input.prompt,
      concept: input.concept,
      difficulty: input.difficulty,
      type: input.type,
      options: input.options,
      correct_option: input.correctOption,
      position: input.position,
    }));
    const { data, error } = await getSupabaseAdmin()
      .from('questions')
      .insert(rows)
      .select(QUESTION_COLUMNS)
      .returns<QuestionRow[]>();
    failOnDbError(error, 'Could not upload the questions.');
    return (data ?? []).map(toQuestion);
  }

  async updateQuestion(id: string, input: Partial<Omit<CatalogQuestion, 'id' | 'subjectId'>>): Promise<CatalogQuestion> {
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
    const { data, error } = await getSupabaseAdmin()
      .from('questions')
      .update(patch)
      .eq('id', id)
      .select(QUESTION_COLUMNS)
      .single<QuestionRow>();
    failOnDbError(error, 'Could not update the question.');
    return toQuestion(data!);
  }

  async findQuestion(id: string): Promise<CatalogQuestion | null> {
    const { data, error } = await getSupabaseAdmin()
      .from('questions')
      .select(QUESTION_COLUMNS)
      .eq('id', id)
      .maybeSingle<QuestionRow>();
    failOnDbError(error, 'Could not load the question.');
    return data ? toQuestion(data) : null;
  }

  async deleteQuestion(id: string): Promise<void> {
    const { error } = await getSupabaseAdmin().from('questions').delete().eq('id', id);
    failOnDbError(error, 'Could not delete the question.');
  }

  listContents(chapterId: string): Promise<Array<ChapterContent & { storagePath: string | null }>> {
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
        // Images are stored as links in the existing schema; mime_type marks
        // them so the API can expose them as `image` again.
        kind: input.kind === 'image' ? 'link' : input.kind,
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

  async findContent(id: string): Promise<ChapterContent & { storagePath: string | null } | null> {
    const { data, error } = await getSupabaseAdmin()
      .from('chapter_contents')
      .select(CONTENT_COLUMNS)
      .eq('id', id)
      .maybeSingle<ContentRow>();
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
  async getQuestionStats(subjectId: string): Promise<
    Array<{ topicId: string; difficulty: string; type: string; count: number }> | null
  > {
    try {
      const { data, error } = await getSupabaseAdmin().rpc('catalog_question_stats', {
        p_subject_id: subjectId,
      });
      failOnDbError(error, 'Could not load bank statistics.');
      const rows = (data ?? []) as Array<{
        topic_id: string;
        difficulty: string;
        type: string;
        question_count: number | string;
      }>;
      return rows.map((row) => ({
        topicId: row.topic_id,
        difficulty: row.difficulty,
        type: row.type,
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

  async importBulk(payload: unknown): Promise<Record<string, unknown>> {
    const { data, error } = await getSupabaseAdmin().rpc('import_catalog_bulk', { payload });
    failOnDbError(error, 'Could not import catalog data.');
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
