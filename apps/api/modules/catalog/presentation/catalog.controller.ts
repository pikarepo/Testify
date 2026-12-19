import type { ProfileSnapshot } from 'app-domain';
import { BadRequestError, ForbiddenError } from 'app-domain';
import {
  assignSubjectDto,
  catalogImportDto,
  catalogQueryDto,
  chapterCreateDto,
  chapterListQueryDto,
  chapterUpdateDto,
  classCreateDto,
  classroomSelectDto,
  classUpdateDto,
  contentFolderCreateDto,
  contentFolderUpdateDto,
  contentLinkDto,
  contentMoveDto,
  idSchema,
  midtermCreateDto,
  midtermListQueryDto,
  midtermUpdateDto,
  myAssignmentQueryDto,
  paginationQueryDto,
  questionBulkDeleteQueryDto,
  questionBulkDto,
  questionCreateDto,
  questionListQueryDto,
  questionUpdateDto,
  quizAssignmentCreateDto,
  quizAssignmentUpdateDto,
  semesterCreateDto,
  semesterUpdateDto,
  subjectCreateDto,
  subjectUpdateDto,
  topicCreateDto,
  topicListQueryDto,
  topicUpdateDto,
  verifyAssignmentPasswordDto,
} from 'app-shared';
import type { Context } from 'hono';
import { type ZodSchema, z } from 'zod';
import { BaseController } from '../../../core/controller/base.controller';
import { contentDisposition } from '../../../lib/content-disposition';
import type { CatalogAppService } from '../application/catalog.app.service';

/**
 * Only a signed-in student is scope-restricted here. Admins keep the explicit
 * catalog filters; internal callers (no profile) keep their legacy behaviour.
 */
function studentProfile(c: Context): ProfileSnapshot | undefined {
  const profile = c.get('profile') as ProfileSnapshot | undefined;
  return profile && profile.role !== 'admin' ? profile : undefined;
}

/** Repeated .pdf/.zip suffixes (any case) are never meaningful in a title. */
const REPEATED_CONTENT_EXTENSION = /\.(?:pdf|zip)(?:\.(?:pdf|zip))*$/i;

function stripContentExtensions(title: string): string {
  return title.replace(REPEATED_CONTENT_EXTENSION, '').trim();
}

/** Store titles without an extension; download headers and the UI add one. */
function normalizeUploadTitle(title: string): string {
  return stripContentExtensions(title) || 'content';
}

/** A multipart folder id is optional; an empty value means the chapter root. */
function formFolderId(value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string') throw new BadRequestError('Choose a valid folder.');
  const parsed = idSchema.safeParse(value);
  if (!parsed.success) throw new BadRequestError('Choose a valid folder.');
  return parsed.data;
}

/** Query/body values may arrive as arrays or comma-separated strings. */
function csvQuery(value: unknown): string[] | undefined {
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === 'string');
  }
  if (typeof value === 'string') {
    const items = value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    return items.length > 0 ? items : undefined;
  }
  return undefined;
}

/**
 * Shared assignment schemas may not carry `types` yet. Parse the typed body
 * first, then forward the raw field so style filters survive until the DTO is
 * updated. A CSV string is normalised to the array shape the DTO expects.
 */
async function parseAssignmentBody<T>(c: Context, schema: ZodSchema<T>): Promise<T> {
  const raw: unknown = await c.req.json();
  const source: Record<string, unknown> =
    raw !== null && typeof raw === 'object' && !Array.isArray(raw)
      ? { ...(raw as Record<string, unknown>) }
      : {};
  const rawTypes = source.types;
  if (rawTypes === null) source.types = [];
  else if (typeof rawTypes === 'string') source.types = csvQuery(rawTypes) ?? [];
  let parsed: Record<string, unknown>;
  try {
    parsed = schema.parse(source) as unknown as Record<string, unknown>;
  } catch (error) {
    // The DTO enum only knows canonical styles; validate the rest of the body
    // and let the catalog normalizer resolve aliases such as `diect`.
    if (source.types === undefined) throw error;
    const withoutTypes = { ...source };
    delete withoutTypes.types;
    parsed = schema.parse(withoutTypes) as unknown as Record<string, unknown>;
    parsed.types = source.types;
  }
  if (parsed.types === undefined && source.types !== undefined) {
    parsed.types = source.types;
  }
  return parsed as T;
}

export class CatalogController extends BaseController<CatalogAppService> {
  // ── Semesters & classes ─────────────────────────────────────────────────────
  listSemesters = async (c: Context) => this.ok(c, await this.service.listSemesters());

  createSemester = async (c: Context) =>
    this.created(c, await this.service.createSemester(await this.body(c, semesterCreateDto)));

  updateSemester = async (c: Context) =>
    this.ok(
      c,
      await this.service.updateSemester(
        this.param(c, 'id', idSchema),
        await this.body(c, semesterUpdateDto),
      ),
    );

  deleteSemester = async (c: Context) => {
    await this.service.deleteSemester(this.param(c, 'id', idSchema));
    return this.noContent(c);
  };

  listClasses = async (c: Context) => {
    const query = this.query(c, catalogQueryDto);
    // Before classroom selection there is no profile semester yet, so the
    // requested semester is only used for enrolment discovery. Once assigned,
    // the signed-in semester wins and a forged filter cannot enumerate others.
    const profile = c.get('profile') as ProfileSnapshot | undefined;
    const semesterId =
      profile && profile.role !== 'admin' && profile.semesterId
        ? profile.semesterId
        : query.semesterId;
    return this.ok(c, await this.service.listClasses(semesterId));
  };

  createClass = async (c: Context) =>
    this.created(c, await this.service.createClass(await this.body(c, classCreateDto)));

  updateClass = async (c: Context) =>
    this.ok(
      c,
      await this.service.updateClass(
        this.param(c, 'id', idSchema),
        await this.body(c, classUpdateDto),
      ),
    );

  deleteClass = async (c: Context) => {
    await this.service.deleteClass(this.param(c, 'id', idSchema));
    return this.noContent(c);
  };

  selectClassroom = async (c: Context) => {
    const { semesterId, classId } = await this.body(c, classroomSelectDto);
    await this.service.setClassroom(c.get('userId'), semesterId, classId);
    return this.ok(c, { semesterId, classId });
  };

  // ── Midterm exam periods ───────────────────────────────────────────────────
  listMidterms = async (c: Context) => {
    const query = this.query(c, midtermListQueryDto);
    return this.ok(
      c,
      await this.service.listMidterms(query.semesterId, query.classId, c.get('profile')),
    );
  };

  createMidterm = async (c: Context) =>
    this.created(c, await this.service.createMidterm(await this.body(c, midtermCreateDto)));

  updateMidterm = async (c: Context) =>
    this.ok(
      c,
      await this.service.updateMidterm(
        this.param(c, 'id', idSchema),
        await this.body(c, midtermUpdateDto),
      ),
    );

  deleteMidterm = async (c: Context) => {
    await this.service.deleteMidterm(this.param(c, 'id', idSchema));
    return this.noContent(c);
  };

  // ── Subjects ───────────────────────────────────────────────────────────────
  listSubjects = async (c: Context) => {
    const query = this.query(c, catalogQueryDto);
    const profile = studentProfile(c);
    return this.ok(
      c,
      await this.service.listSubjects(profile ? undefined : query.classId, profile),
    );
  };

  createSubject = async (c: Context) =>
    this.created(c, await this.service.createSubject(await this.body(c, subjectCreateDto)));

  updateSubject = async (c: Context) =>
    this.ok(
      c,
      await this.service.updateSubject(
        this.param(c, 'id', idSchema),
        await this.body(c, subjectUpdateDto),
      ),
    );

  deleteSubject = async (c: Context) => {
    await this.service.deleteSubject(this.param(c, 'id', idSchema));
    return this.noContent(c);
  };

  assignSubject = async (c: Context) => {
    const subjectId = this.param(c, 'id', idSchema);
    const { classId } = await this.body(c, assignSubjectDto);
    await this.service.assignSubject(classId, subjectId);
    return this.ok(c, { classId, subjectId });
  };

  unassignSubject = async (c: Context) =>
    this.ok(
      c,
      await this.service.unassignSubject(
        this.param(c, 'classId', idSchema),
        this.param(c, 'id', idSchema),
      ),
    );

  subjectTree = async (c: Context) =>
    this.ok(
      c,
      await this.service.getSubjectTree(
        this.param(c, 'id', idSchema),
        undefined,
        studentProfile(c),
      ),
    );

  // ── Chapters & topics ──────────────────────────────────────────────────────
  listChapters = async (c: Context) => {
    const { subjectId, limit, offset } = this.query(c, chapterListQueryDto);
    const profile = studentProfile(c);
    // Students never reach the unscoped admin list, even without a subjectId.
    const chapters = await this.service.listChapters(subjectId, limit, offset, profile);
    return this.ok(c, chapters);
  };

  listAllChapters = async (c: Context) => {
    const { limit, offset } = this.query(c, paginationQueryDto);
    return this.ok(c, await this.service.listAllChapters(limit, offset));
  };

  createChapter = async (c: Context) =>
    this.created(c, await this.service.createChapter(await this.body(c, chapterCreateDto)));

  updateChapter = async (c: Context) =>
    this.ok(
      c,
      await this.service.updateChapter(
        this.param(c, 'id', idSchema),
        await this.body(c, chapterUpdateDto),
      ),
    );

  deleteChapter = async (c: Context) => {
    await this.service.deleteChapter(this.param(c, 'id', idSchema));
    return this.noContent(c);
  };

  listTopics = async (c: Context) => {
    const query = this.query(c, topicListQueryDto);
    return this.ok(
      c,
      await this.service.listTopics(
        query.chapterId,
        query.subjectId,
        query.limit,
        query.offset,
        studentProfile(c),
      ),
    );
  };

  createTopic = async (c: Context) =>
    this.created(c, await this.service.createTopic(await this.body(c, topicCreateDto)));

  updateTopic = async (c: Context) =>
    this.ok(
      c,
      await this.service.updateTopic(
        this.param(c, 'id', idSchema),
        await this.body(c, topicUpdateDto),
      ),
    );

  deleteTopic = async (c: Context) => {
    await this.service.deleteTopic(this.param(c, 'id', idSchema));
    return this.noContent(c);
  };

  // ── Questions ──────────────────────────────────────────────────────────────
  listQuestions = async (c: Context) => {
    const query = this.query(c, questionListQueryDto);
    const extra = query as unknown as Record<string, unknown>;
    // Read raw values too: older shared query schemas strip unknown keys.
    const rawKinds = c.req.query('questionKinds');
    const rawTypes = c.req.query('types');
    const rawMode = c.req.query('difficultyMode');
    const parsedDifficultyMode = extra.difficultyMode;
    let difficultyMode = rawMode ?? undefined;
    if (typeof parsedDifficultyMode === 'string') {
      difficultyMode = parsedDifficultyMode;
    }
    const profile = c.get('profile') as { role?: string } | undefined;
    return this.ok(
      c,
      await this.service.listQuestions(
        {
          subjectId: query.subjectId,
          chapterId: query.chapterId,
          topicId: query.topicId,
          questionKinds: csvQuery(extra.questionKinds) ?? csvQuery(rawKinds),
          types: csvQuery(extra.types) ?? csvQuery(rawTypes),
          difficultyMode,
          // An omitted limit means "all questions": the repository pages internally
          // so Supabase's 1000-row response cap cannot truncate the bank.
          limit: c.req.query('limit') === undefined ? undefined : query.limit,
          offset: query.offset,
          includeTotal: query.includeTotal,
        },
        // Admins need grading fields to edit questions; every other caller
        // (including the practice builder) gets a payload without answers.
        { includeAnswers: profile?.role === 'admin' },
        studentProfile(c),
      ),
    );
  };

  createQuestion = async (c: Context) =>
    this.created(c, await this.service.createQuestion(await this.body(c, questionCreateDto)));

  uploadQuestions = async (c: Context) => {
    const { questions } = await this.body(c, questionBulkDto);
    const created = await this.service.createQuestions(questions);
    return this.created(c, { count: created.length });
  };

  importCatalog = async (c: Context) => {
    const payload = await this.body(c, catalogImportDto);
    const result = await this.service.importBulk(payload as unknown as Record<string, unknown>);
    return this.ok(c, result);
  };

  updateQuestion = async (c: Context) =>
    this.ok(
      c,
      await this.service.updateQuestion(
        this.param(c, 'id', idSchema),
        await this.body(c, questionUpdateDto),
      ),
    );

  deleteQuestion = async (c: Context) => {
    await this.service.deleteQuestion(this.param(c, 'id', idSchema));
    return this.noContent(c);
  };

  deleteQuestions = async (c: Context) => {
    const query = this.query(c, questionBulkDeleteQueryDto);
    const deleted = await this.service.deleteQuestions({
      subjectId: query.subjectId,
      chapterId: query.chapterId,
      topicId: query.topicId,
    });
    return this.ok(c, { deleted });
  };

  uploadQuestionImage = async (c: Context) => {
    const questionId = this.param(c, 'id', idSchema);
    const form = await c.req.parseBody();
    const file = form.file;
    if (!(file instanceof File)) throw new BadRequestError('Choose an image to upload.');
    return this.created(c, await this.service.uploadQuestionAsset(questionId, 'image', file));
  };

  uploadQuestionPdf = async (c: Context) => {
    const questionId = this.param(c, 'id', idSchema);
    const form = await c.req.parseBody();
    const file = form.file;
    if (!(file instanceof File)) throw new BadRequestError('Choose a PDF to upload.');
    return this.created(c, await this.service.uploadQuestionAsset(questionId, 'pdf', file));
  };

  removeQuestionAsset = async (c: Context) => {
    const kind = this.param(c, 'kind', z.enum(['image', 'pdf']));
    await this.service.removeQuestionAsset(this.param(c, 'id', idSchema), kind);
    return this.noContent(c);
  };

  // ── Chapter content ────────────────────────────────────────────────────────
  listContent = async (c: Context) =>
    this.ok(c, await this.service.listContents(this.param(c, 'id', idSchema), studentProfile(c)));

  listFolders = async (c: Context) =>
    this.ok(c, await this.service.listFolders(this.param(c, 'id', idSchema), studentProfile(c)));

  createFolder = async (c: Context) => {
    const chapterId = this.param(c, 'id', idSchema);
    const input = await this.body(c, contentFolderCreateDto);
    return this.created(c, await this.service.createFolder(chapterId, input.name));
  };

  updateFolder = async (c: Context) => {
    const id = this.param(c, 'id', idSchema);
    const input = await this.body(c, contentFolderUpdateDto);
    return this.ok(c, await this.service.updateFolder(id, input.name));
  };

  deleteFolder = async (c: Context) => {
    await this.service.deleteFolder(this.param(c, 'id', idSchema));
    return this.noContent(c);
  };

  moveContent = async (c: Context) => {
    const id = this.param(c, 'id', idSchema);
    const input = await this.body(c, contentMoveDto);
    return this.ok(c, await this.service.moveContent(id, input.folderId));
  };

  uploadContent = async (c: Context) => {
    const chapterId = this.param(c, 'id', idSchema);
    const form = await c.req.parseBody();
    const file = form.file;
    if (!(file instanceof File)) {
      throw new BadRequestError('Choose a PDF file to upload.');
    }
    const chosenTitle =
      typeof form.title === 'string' && form.title.trim() ? form.title.trim() : file.name;
    return this.created(
      c,
      await this.service.createPdfContent(
        chapterId,
        normalizeUploadTitle(chosenTitle),
        file,
        c.get('userId'),
        formFolderId(form.folderId),
      ),
    );
  };

  uploadZip = async (c: Context) => {
    const chapterId = this.param(c, 'id', idSchema);
    const form = await c.req.parseBody();
    const file = form.file;
    if (!(file instanceof File)) {
      throw new BadRequestError('Choose a ZIP file to upload.');
    }
    const chosenTitle =
      typeof form.title === 'string' && form.title.trim() ? form.title.trim() : file.name;
    return this.created(
      c,
      await this.service.createZipContent(
        chapterId,
        normalizeUploadTitle(chosenTitle),
        file,
        c.get('userId'),
        file.name,
        formFolderId(form.folderId),
      ),
    );
  };

  /** Authenticated byte proxy; the browser never receives a signed URL. */
  downloadContent = async (c: Context) => {
    const id = this.param(c, 'id', idSchema);
    const file = await this.service.downloadContent(id, studentProfile(c));
    c.header('Content-Type', file.mimeType);
    c.header('Content-Disposition', contentDisposition(file.title, id, file.mimeType));
    c.header('Cache-Control', 'no-store');
    return c.body(file.bytes, 200);
  };

  /** Private content via a one-hour, path-scoped capability token. */
  signedContent = async (c: Context) => {
    const token = c.req.query('token');
    if (!token) throw new BadRequestError('A signed URL token is required.');
    const profile = c.get('profile') as ProfileSnapshot | undefined;
    const file = await this.service.resolveSignedContent(token, profile);
    c.header('Content-Type', file.mimeType);
    c.header('X-Content-Type-Options', 'nosniff');
    // biome-ignore lint/suspicious/noControlCharactersInRegex: strip C0 control chars intentionally
    const unsafeTitleChars = /[\u0000-\u001f\u007f"\\/;]+/g;
    const safeTitle = (file.title || 'content').replace(unsafeTitleChars, ' ').trim() || 'content';
    const inlineTypes = new Set([
      'application/pdf',
      'image/png',
      'image/jpeg',
      'image/webp',
      'image/gif',
      'text/plain',
      'text/csv',
      'audio/mpeg',
      'audio/wav',
      'video/mp4',
      'video/webm',
      'video/quicktime',
    ]);
    const disposition = inlineTypes.has(file.mimeType) ? 'inline' : 'attachment';
    c.header('Content-Disposition', `${disposition}; filename="${encodeURIComponent(safeTitle)}"`);
    c.header('Cache-Control', 'private, max-age=3600');
    return c.body(file.bytes, 200);
  };

  createLinkContent = async (c: Context) => {
    const chapterId = this.param(c, 'id', idSchema);
    const input = await this.body(c, contentLinkDto);
    return this.created(c, await this.service.createLinkContent({ ...input, chapterId }));
  };

  deleteContent = async (c: Context) => {
    await this.service.deleteContent(this.param(c, 'id', idSchema));
    return this.noContent(c);
  };

  // ── Quiz assignments ────────────────────────────────────────────────────────
  listAssignments = async (c: Context) => this.ok(c, await this.service.listAssignments());

  listMyAssignments = async (c: Context) => {
    const { midtermId } = this.query(c, myAssignmentQueryDto);
    return this.ok(c, await this.service.listMyAssignments(c.get('profile'), midtermId));
  };

  verifyAssignmentPassword = async (c: Context) => {
    const { password } = await this.body(c, verifyAssignmentPasswordDto);
    const profile = c.get('profile') as ProfileSnapshot | undefined;
    if (!profile) throw new ForbiddenError('Class access is required to unlock this assignment.');
    const assignment = await this.service.getAssignable(
      this.param(c, 'id', idSchema),
      profile,
      undefined,
      { allowExpired: true },
    );
    await this.service.verifyAssignmentPassword(assignment, password);
    return this.ok(c, { valid: true });
  };

  createAssignment = async (c: Context) =>
    this.created(
      c,
      await this.service.createAssignment(
        c.get('userId'),
        await parseAssignmentBody(c, quizAssignmentCreateDto),
      ),
    );

  updateAssignment = async (c: Context) =>
    this.ok(
      c,
      await this.service.updateAssignment(
        this.param(c, 'id', idSchema),
        await parseAssignmentBody(c, quizAssignmentUpdateDto),
      ),
    );

  deleteAssignment = async (c: Context) => {
    await this.service.deleteAssignment(this.param(c, 'id', idSchema));
    return this.noContent(c);
  };

  uploadInstructionFile = async (c: Context) => {
    const form = await c.req.parseBody();
    const file = form.file;
    if (!(file instanceof File)) throw new BadRequestError('Choose the teacher file to upload.');
    return this.created(
      c,
      await this.service.uploadInstructionFile(this.param(c, 'id', idSchema), file),
    );
  };

  removeInstructionFile = async (c: Context) =>
    this.ok(c, await this.service.removeInstructionFile(this.param(c, 'id', idSchema)));

  uploadImage = async (c: Context) => {
    const chapterId = this.param(c, 'id', idSchema);
    const form = await c.req.parseBody();
    const file = form.file;
    if (!(file instanceof File)) {
      throw new BadRequestError('Choose an image to upload.');
    }
    const title =
      typeof form.title === 'string' && form.title.trim() ? form.title.trim() : file.name;
    return this.created(
      c,
      await this.service.createImageContent(
        chapterId,
        title,
        file,
        c.get('userId'),
        formFolderId(form.folderId),
      ),
    );
  };
}
