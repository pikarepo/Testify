import { BadRequestError } from 'app-domain';
import {
  AssignSubjectDTOSchema,
  CatalogImportDTOSchema,
  CatalogQuerySchema,
  ChapterCreateDTOSchema,
  ChapterListQuerySchema,
  ChapterUpdateDTOSchema,
  ClassCreateDTOSchema,
  ClassUpdateDTOSchema,
  ClassroomSelectDTOSchema,
  ContentLinkDTOSchema,
  MidtermCreateDTOSchema,
  MidtermListQuerySchema,
  MidtermUpdateDTOSchema,
  MyAssignmentQuerySchema,
  PaginationQuerySchema,
  QuestionBulkDeleteQuerySchema,
  QuestionBulkDTOSchema,
  QuestionCreateDTOSchema,
  QuestionListQuerySchema,
  QuestionUpdateDTOSchema,
  QuizAssignmentCreateDTOSchema,
  QuizAssignmentUpdateDTOSchema,
  SemesterCreateDTOSchema,
  SemesterUpdateDTOSchema,
  SubjectCreateDTOSchema,
  SubjectUpdateDTOSchema,
  TopicCreateDTOSchema,
  TopicListQuerySchema,
  TopicUpdateDTOSchema,
} from 'app-shared';
import type { Context } from 'hono';
import { z } from 'zod';
import { BaseController } from '../../../core/controller/base.controller';
import type { CatalogAppService } from '../application/catalog.app.service';

const IdSchema = z.uuid();

export class CatalogController extends BaseController<CatalogAppService> {
  // ── Semesters & classes ─────────────────────────────────────────────────────
  listSemesters = async (c: Context) => this.ok(c, await this.service.listSemesters());

  createSemester = async (c: Context) =>
    this.created(c, await this.service.createSemester(await this.body(c, SemesterCreateDTOSchema)));

  updateSemester = async (c: Context) =>
    this.ok(
      c,
      await this.service.updateSemester(
        this.param(c, 'id', IdSchema),
        await this.body(c, SemesterUpdateDTOSchema),
      ),
    );

  deleteSemester = async (c: Context) => {
    await this.service.deleteSemester(this.param(c, 'id', IdSchema));
    return this.noContent(c);
  };

  listClasses = async (c: Context) => {
    const query = this.query(c, CatalogQuerySchema);
    return this.ok(c, await this.service.listClasses(query.semesterId));
  };

  createClass = async (c: Context) =>
    this.created(c, await this.service.createClass(await this.body(c, ClassCreateDTOSchema)));

  updateClass = async (c: Context) =>
    this.ok(
      c,
      await this.service.updateClass(
        this.param(c, 'id', IdSchema),
        await this.body(c, ClassUpdateDTOSchema),
      ),
    );

  deleteClass = async (c: Context) => {
    await this.service.deleteClass(this.param(c, 'id', IdSchema));
    return this.noContent(c);
  };

  selectClassroom = async (c: Context) => {
    const { semesterId, classId } = await this.body(c, ClassroomSelectDTOSchema);
    await this.service.setClassroom(c.get('userId'), semesterId, classId);
    return this.ok(c, { semesterId, classId });
  };

  // ── Midterm exam periods ───────────────────────────────────────────────────
  listMidterms = async (c: Context) => {
    const query = this.query(c, MidtermListQuerySchema);
    return this.ok(
      c,
      await this.service.listMidterms(query.semesterId, query.classId, c.get('profile')),
    );
  };

  createMidterm = async (c: Context) =>
    this.created(c, await this.service.createMidterm(await this.body(c, MidtermCreateDTOSchema)));

  updateMidterm = async (c: Context) =>
    this.ok(
      c,
      await this.service.updateMidterm(
        this.param(c, 'id', IdSchema),
        await this.body(c, MidtermUpdateDTOSchema),
      ),
    );

  deleteMidterm = async (c: Context) => {
    await this.service.deleteMidterm(this.param(c, 'id', IdSchema));
    return this.noContent(c);
  };

  // ── Subjects ───────────────────────────────────────────────────────────────
  listSubjects = async (c: Context) => {
    const query = this.query(c, CatalogQuerySchema);
    return this.ok(c, await this.service.listSubjects(query.classId));
  };

  createSubject = async (c: Context) =>
    this.created(c, await this.service.createSubject(await this.body(c, SubjectCreateDTOSchema)));

  updateSubject = async (c: Context) =>
    this.ok(
      c,
      await this.service.updateSubject(
        this.param(c, 'id', IdSchema),
        await this.body(c, SubjectUpdateDTOSchema),
      ),
    );

  deleteSubject = async (c: Context) => {
    await this.service.deleteSubject(this.param(c, 'id', IdSchema));
    return this.noContent(c);
  };

  assignSubject = async (c: Context) => {
    const subjectId = this.param(c, 'id', IdSchema);
    const { classId } = await this.body(c, AssignSubjectDTOSchema);
    await this.service.assignSubject(classId, subjectId);
    return this.ok(c, { classId, subjectId });
  };

  unassignSubject = async (c: Context) =>
    this.ok(
      c,
      await this.service.unassignSubject(
        this.param(c, 'classId', IdSchema),
        this.param(c, 'id', IdSchema),
      ),
    );

  subjectTree = async (c: Context) =>
    this.ok(c, await this.service.getSubjectTree(this.param(c, 'id', IdSchema)));

  // ── Chapters & topics ──────────────────────────────────────────────────────
  listChapters = async (c: Context) => {
    const { subjectId, limit, offset } = this.query(c, ChapterListQuerySchema);
    const chapters = subjectId
      ? await this.service.listChapters(subjectId, limit, offset)
      : await this.service.listAllChapters(limit, offset);
    return this.ok(c, chapters);
  };

  listAllChapters = async (c: Context) => {
    const { limit, offset } = this.query(c, PaginationQuerySchema);
    return this.ok(c, await this.service.listAllChapters(limit, offset));
  };

  createChapter = async (c: Context) =>
    this.created(c, await this.service.createChapter(await this.body(c, ChapterCreateDTOSchema)));

  updateChapter = async (c: Context) =>
    this.ok(
      c,
      await this.service.updateChapter(
        this.param(c, 'id', IdSchema),
        await this.body(c, ChapterUpdateDTOSchema),
      ),
    );

  deleteChapter = async (c: Context) => {
    await this.service.deleteChapter(this.param(c, 'id', IdSchema));
    return this.noContent(c);
  };

  listTopics = async (c: Context) => {
    const query = this.query(c, TopicListQuerySchema);
    return this.ok(
      c,
      await this.service.listTopics(query.chapterId, query.subjectId, query.limit, query.offset),
    );
  };

  createTopic = async (c: Context) =>
    this.created(c, await this.service.createTopic(await this.body(c, TopicCreateDTOSchema)));

  updateTopic = async (c: Context) =>
    this.ok(
      c,
      await this.service.updateTopic(
        this.param(c, 'id', IdSchema),
        await this.body(c, TopicUpdateDTOSchema),
      ),
    );

  deleteTopic = async (c: Context) => {
    await this.service.deleteTopic(this.param(c, 'id', IdSchema));
    return this.noContent(c);
  };

  // ── Questions ──────────────────────────────────────────────────────────────
  listQuestions = async (c: Context) => {
    const query = this.query(c, QuestionListQuerySchema);
    return this.ok(
      c,
      await this.service.listQuestions({
        subjectId: query.subjectId,
        chapterId: query.chapterId,
        topicId: query.topicId,
        // An omitted limit means "all questions": the repository pages internally
        // so Supabase's 1000-row response cap cannot truncate the bank.
        limit: c.req.query('limit') === undefined ? undefined : query.limit,
        offset: query.offset,
        includeTotal: query.includeTotal,
      }),
    );
  };

  createQuestion = async (c: Context) =>
    this.created(c, await this.service.createQuestion(await this.body(c, QuestionCreateDTOSchema)));

  uploadQuestions = async (c: Context) => {
    const { questions } = await this.body(c, QuestionBulkDTOSchema);
    const created = await this.service.createQuestions(questions);
    return this.created(c, { count: created.length });
  };

  importCatalog = async (c: Context) => {
    const payload = await this.body(c, CatalogImportDTOSchema);
    const result = await this.service.importBulk(payload as unknown as Record<string, unknown>);
    return this.ok(c, result);
  };

  updateQuestion = async (c: Context) =>
    this.ok(
      c,
      await this.service.updateQuestion(
        this.param(c, 'id', IdSchema),
        await this.body(c, QuestionUpdateDTOSchema),
      ),
    );

  deleteQuestion = async (c: Context) => {
    await this.service.deleteQuestion(this.param(c, 'id', IdSchema));
    return this.noContent(c);
  };

  deleteQuestions = async (c: Context) => {
    const query = this.query(c, QuestionBulkDeleteQuerySchema);
    const deleted = await this.service.deleteQuestions({
      subjectId: query.subjectId,
      chapterId: query.chapterId,
      topicId: query.topicId,
    });
    return this.ok(c, { deleted });
  };

  uploadQuestionImage = async (c: Context) => {
    const questionId = this.param(c, 'id', IdSchema);
    const form = await c.req.parseBody();
    const file = form['file'];
    if (!(file instanceof File)) throw new BadRequestError('Choose an image to upload.');
    return this.created(
      c,
      await this.service.uploadQuestionAsset(questionId, 'image', file),
    );
  };

  uploadQuestionPdf = async (c: Context) => {
    const questionId = this.param(c, 'id', IdSchema);
    const form = await c.req.parseBody();
    const file = form['file'];
    if (!(file instanceof File)) throw new BadRequestError('Choose a PDF to upload.');
    return this.created(
      c,
      await this.service.uploadQuestionAsset(questionId, 'pdf', file),
    );
  };

  removeQuestionAsset = async (c: Context) => {
    const kind = this.param(c, 'kind', z.enum(['image', 'pdf']));
    await this.service.removeQuestionAsset(this.param(c, 'id', IdSchema), kind);
    return this.noContent(c);
  };

  // ── Chapter content ────────────────────────────────────────────────────────
  listContent = async (c: Context) =>
    this.ok(c, await this.service.listContents(this.param(c, 'id', IdSchema)));

  uploadContent = async (c: Context) => {
    const chapterId = this.param(c, 'id', IdSchema);
    const form = await c.req.parseBody();
    const file = form['file'];
    if (!(file instanceof File)) {
      throw new BadRequestError('Choose a PDF file to upload.');
    }
    const title =
      typeof form['title'] === 'string' && form['title'].trim()
        ? form['title'].trim()
        : file.name;
    return this.created(
      c,
      await this.service.createPdfContent(chapterId, title, file, c.get('userId')),
    );
  };

  createLinkContent = async (c: Context) => {
    const chapterId = this.param(c, 'id', IdSchema);
    const input = await this.body(c, ContentLinkDTOSchema);
    return this.created(c, await this.service.createLinkContent({ ...input, chapterId }));
  };

  deleteContent = async (c: Context) => {
    await this.service.deleteContent(this.param(c, 'id', IdSchema));
    return this.noContent(c);
  };

  // ── Quiz assignments ────────────────────────────────────────────────────────
  listAssignments = async (c: Context) => this.ok(c, await this.service.listAssignments());

  listMyAssignments = async (c: Context) => {
    const { midtermId } = this.query(c, MyAssignmentQuerySchema);
    return this.ok(c, await this.service.listMyAssignments(c.get('profile'), midtermId));
  };

  createAssignment = async (c: Context) =>
    this.created(
      c,
      await this.service.createAssignment(
        c.get('userId'),
        await this.body(c, QuizAssignmentCreateDTOSchema),
      ),
    );

  updateAssignment = async (c: Context) =>
    this.ok(
      c,
      await this.service.updateAssignment(
        this.param(c, 'id', IdSchema),
        await this.body(c, QuizAssignmentUpdateDTOSchema),
      ),
    );

  deleteAssignment = async (c: Context) => {
    await this.service.deleteAssignment(this.param(c, 'id', IdSchema));
    return this.noContent(c);
  };

  uploadImage = async (c: Context) => {
    const chapterId = this.param(c, 'id', IdSchema);
    const form = await c.req.parseBody();
    const file = form['file'];
    if (!(file instanceof File)) {
      throw new BadRequestError('Choose an image to upload.');
    }
    const title =
      typeof form['title'] === 'string' && form['title'].trim()
        ? form['title'].trim()
        : file.name;
    return this.created(
      c,
      await this.service.createImageContent(chapterId, title, file, c.get('userId')),
    );
  };
}
