import type { IProfileRepository, ProfileSnapshot } from 'app-domain';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  selectCurrentMidterm,
} from 'app-domain';
import type {
  CatalogChapter,
  CatalogQuestion,
  CatalogTopic,
  ChapterContent,
  ClassRoom,
  Id,
  Midterm,
  midtermCreateType,
  midtermUpdateType,
  QuestionTypeValue,
  QuizAssignment,
  quizAssignmentCreateType,
  quizAssignmentUpdateType,
  Semester,
  Subject,
  SubjectTree,
} from 'app-shared';
import type { AssignmentRepository } from '../infrastructure/assignment.repository';
import type { MidtermRepository } from '../infrastructure/midterm.repository';
import type { QuestionAssetRepository } from '../infrastructure/question-asset.repository';
import {
  type DifficultyModeValue,
  normalizeDifficultyMode,
  normalizeQuestionKinds,
  type QuestionKindValue,
} from '../infrastructure/question-kind';
import {
  assertFound,
  type CatalogRepository,
  type QuestionListScope,
  type QuestionUpdateInput,
  type QuestionWriteInput,
} from '../infrastructure/repositories/catalog.repository';
import {
  ALL_QUESTION_TYPES,
  normalizeQuestionTypes,
} from '../infrastructure/repositories/question-types';
import { contentStorage } from '../infrastructure/storage/local-content-storage';

/** Legacy assignments are MCQ-only and never force a difficulty mix. */
function assignmentKinds(value: unknown): QuestionKindValue[] {
  const kinds = normalizeQuestionKinds(value);
  return kinds.length > 0 ? kinds : ['mcq'];
}

/** 'file_assignment' only when explicitly chosen; legacy rows are quizzes. */
function assignmentKind(value: unknown): 'quiz' | 'file_assignment' {
  return value === 'file_assignment' ? 'file_assignment' : 'quiz';
}

function assignmentDifficultyMode(value: unknown): DifficultyModeValue {
  return normalizeDifficultyMode(value) ?? 'mixed';
}

/** A quiz keeps its requested attempt limit; file assignments never store one. */
function resolveAssignmentMaxAttempts(
  assignmentType: 'quiz' | 'file_assignment',
  requested: unknown,
  stored: number | null | undefined,
): number | null {
  if (assignmentType !== 'quiz') return null;
  if (requested === undefined) return stored ?? null;
  return (requested as number | null | undefined) ?? null;
}

/** Empty/unknown style lists mean every style, matching migration 0020's default. */
function assignmentTypes(value: unknown): QuestionTypeValue[] {
  const types = normalizeQuestionTypes(value);
  return types.length > 0 ? types : [...ALL_QUESTION_TYPES];
}

/** Live practice and student lists must never carry grading fields. */
function withoutAnswers(question: CatalogQuestion): CatalogQuestion {
  const { correctOption: _option, expectedAnswer: _answer, answerHint: _hint, ...safe } = question;
  return safe as CatalogQuestion;
}

interface StudentCatalogScope {
  classId: Id;
  subjectIds: Set<string>;
  chapterIds?: Set<string>;
}

function sameIdSet(next: string[], current: string[]): boolean {
  const ids = new Set(current);
  const incoming = new Set(next);
  return ids.size === incoming.size && [...incoming].every((id) => ids.has(id));
}

function isMidtermCodeConflict(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  // toDatabaseError wraps driver errors in an AppError; the SQLSTATE is kept
  // in `databaseCode` (with `code` retained for legacy/raw errors).
  const value = error as { databaseCode?: unknown; code?: unknown; cause?: unknown };
  if (value.databaseCode === '23505' || value.code === '23505') return true;
  const cause = value.cause as { code?: unknown; message?: unknown } | undefined;
  if (cause?.code === '23505') return true;
  const message =
    typeof cause?.message === 'string'
      ? cause.message
      : typeof (value as { message?: unknown }).message === 'string'
        ? (value as { message: string }).message
        : '';
  return message.includes('midterms_code_unique');
}

function toDateInput(value: Date | string | null | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return value;
}

export class CatalogAppService {
  constructor(
    private readonly repository: CatalogRepository,
    private readonly profiles: IProfileRepository,
    private readonly assignments: AssignmentRepository,
    private readonly questionAssets: QuestionAssetRepository,
    private readonly midterms: MidtermRepository,
  ) {}

  listSemesters(): Promise<Semester[]> {
    return this.repository.listSemesters();
  }

  createSemester(input: {
    code: string;
    name: string;
    startsOn?: Date | string;
    endsOn?: Date | string;
  }) {
    return this.repository.createSemester({
      code: input.code,
      name: input.name,
      startsOn: toDateInput(input.startsOn),
      endsOn: toDateInput(input.endsOn),
    });
  }

  updateSemester(
    id: Id,
    input: Partial<{
      code: string;
      name: string;
      startsOn?: Date | string | null;
      endsOn?: Date | string | null;
      isActive: boolean;
    }>,
  ) {
    return this.repository.updateSemester(id, {
      code: input.code,
      name: input.name,
      startsOn: input.startsOn === undefined ? undefined : toDateInput(input.startsOn),
      endsOn: input.endsOn === undefined ? undefined : toDateInput(input.endsOn),
      isActive: input.isActive,
    });
  }

  deleteSemester(id: Id) {
    return this.repository.deleteSemester(id);
  }

  listClasses(semesterId?: Id): Promise<ClassRoom[]> {
    return this.repository.listClasses(semesterId);
  }

  createClass(input: { code: string; name: string; semesterId: Id }) {
    return this.repository.createClass(input);
  }

  updateClass(id: Id, input: Parameters<CatalogRepository['updateClass']>[1]) {
    return this.repository.updateClass(id, input);
  }

  deleteClass(id: Id) {
    return this.repository.deleteClass(id);
  }

  async listSubjects(classId?: Id, profile?: ProfileSnapshot): Promise<Subject[]> {
    if (profile && profile.role !== 'admin') {
      const scope = await this.studentCatalogScope(profile);
      const rows = await this.repository.listSubjects(scope.classId);
      // The caller's class filter is never trusted; only the signed-in
      // profile's class (and current midterm) decides what is visible.
      return rows.filter((subject) => subject.isActive && scope.subjectIds.has(subject.id));
    }
    return this.repository.listSubjects(classId);
  }

  createSubject(input: { slug: string; name: string; description: string }) {
    return this.repository.createSubject(input);
  }

  updateSubject(id: Id, input: Parameters<CatalogRepository['updateSubject']>[1]) {
    return this.repository.updateSubject(id, input);
  }

  async deleteSubject(id: Id): Promise<void> {
    const chapters = await this.repository.listChapters(id);
    const contentPaths = await this.collectContentPaths(chapters.map((chapter) => chapter.id));
    const assetPaths = await this.questionAssets.collectPathsForScope({ subjectId: id });
    await this.repository.deleteSubject(id);
    await this.removeStoragePaths([...contentPaths, ...assetPaths]);
  }

  assignSubject(classId: Id, subjectId: Id) {
    return this.repository.assignSubject(classId, subjectId);
  }

  unassignSubject(classId: Id, subjectId: Id) {
    return this.repository.unassignSubject(classId, subjectId);
  }

  async listChapters(
    subjectId: Id | undefined,
    limit = 1_000,
    offset = 0,
    profile?: ProfileSnapshot,
  ): Promise<CatalogChapter[]> {
    if (profile && profile.role !== 'admin') {
      const scope = await this.studentCatalogScope(profile);
      if (subjectId) this.assertStudentSubject(scope, subjectId);
      const ids = subjectId ? [subjectId] : [...scope.subjectIds];
      const chapters = await this.repository.listChaptersInSubjects(ids, limit, offset);
      const chapterIds = scope.chapterIds;
      if (!chapterIds) return chapters;
      return chapters.filter((chapter) => chapterIds.has(chapter.id));
    }
    if (!subjectId) return this.repository.listAllChapters(limit, offset);
    return this.repository.listChapters(subjectId, limit, offset);
  }

  listAllChapters(limit = 1_000, offset = 0) {
    return this.repository.listAllChapters(limit, offset);
  }

  createChapter(input: Parameters<CatalogRepository['createChapter']>[0]) {
    return this.repository.createChapter(input);
  }

  updateChapter(id: Id, input: Parameters<CatalogRepository['updateChapter']>[1]) {
    return this.repository.updateChapter(id, input);
  }

  async deleteChapter(id: Id): Promise<void> {
    const contentPaths = await this.collectContentPaths([id]);
    const assetPaths = await this.questionAssets.collectPathsForScope({ chapterId: id });
    await this.repository.deleteChapter(id);
    await this.removeStoragePaths([...contentPaths, ...assetPaths]);
  }

  async listTopics(
    chapterId?: Id,
    subjectId?: Id,
    limit = 1_000,
    offset = 0,
    profile?: ProfileSnapshot,
  ): Promise<CatalogTopic[]> {
    if (profile && profile.role !== 'admin') {
      const scope = await this.studentCatalogScope(profile);
      if (subjectId) this.assertStudentSubject(scope, subjectId);
      const chapters = await this.allowedChapters(scope);
      const byId = new Map(chapters.map((chapter) => [chapter.id, chapter]));
      if (chapterId) {
        const chapter = byId.get(chapterId);
        if (!chapter || (subjectId && chapter.subjectId !== subjectId)) {
          throw new NotFoundError('Topic not found.');
        }
      }
      let rows: CatalogTopic[];
      if (chapterId) {
        rows = await this.repository.listTopics(chapterId, undefined, limit, offset);
      } else if (subjectId) {
        rows = await this.repository.listTopics(undefined, subjectId, limit, offset);
      } else {
        rows = await this.repository.listTopicsInChapters([...byId.keys()], limit, offset);
      }
      const chapterIds = scope.chapterIds;
      if (!chapterIds) return rows;
      return rows.filter((topic) => chapterIds.has(topic.chapterId));
    }
    return this.repository.listTopics(chapterId, subjectId, limit, offset);
  }

  createTopic(input: Parameters<CatalogRepository['createTopic']>[0]) {
    return this.repository.createTopic(input);
  }

  updateTopic(id: Id, input: Parameters<CatalogRepository['updateTopic']>[1]) {
    return this.repository.updateTopic(id, input);
  }

  async deleteTopic(id: Id): Promise<void> {
    const assetPaths = await this.questionAssets.collectPathsForScope({ topicId: id });
    await this.repository.deleteTopic(id);
    await this.removeStoragePaths(assetPaths);
  }

  async listQuestions(
    scope: QuestionListScope = {},
    options: { includeAnswers?: boolean } = {},
    profile?: ProfileSnapshot,
  ): Promise<
    CatalogQuestion[] | { items: CatalogQuestion[]; total: number; limit: number; offset: number }
  > {
    let effectiveScope = scope;
    if (profile && profile.role !== 'admin') {
      const student = await this.studentCatalogScope(profile);
      if (scope.subjectId) this.assertStudentSubject(student, scope.subjectId);
      const chapters = await this.allowedChapters(student);
      const chapterIds = [...new Set(chapters.map((chapter) => chapter.id))];
      if (scope.chapterId && !chapterIds.includes(scope.chapterId)) {
        throw new NotFoundError('Question not found.');
      }
      if (scope.topicId) {
        const topics = await this.repository.listTopicsInChapters(chapterIds);
        const topic = topics.find((item) => item.id === scope.topicId);
        if (!topic || (scope.chapterId && topic.chapterId !== scope.chapterId)) {
          throw new NotFoundError('Question not found.');
        }
      }
      // Subject/chapter predicates are derived from the profile; a forged
      // subjectId was already rejected above instead of being forwarded.
      effectiveScope = {
        ...scope,
        subjectIds: scope.subjectId ? undefined : [...student.subjectIds],
        chapterIds,
      };
    }
    const result = await this.repository.listQuestions(effectiveScope);
    const present = (questions: CatalogQuestion[]): Promise<CatalogQuestion[]> =>
      this.decorateQuestions(questions).then((rows) =>
        options.includeAnswers ? rows : rows.map(withoutAnswers),
      );
    if (Array.isArray(result)) return present(result);
    return { ...result, items: await present(result.items) };
  }

  async getQuestionStats(subjectId: Id) {
    return this.repository.getQuestionStats(subjectId);
  }

  /** One grouped statistics query for every subject. */
  async getQuestionStatsForSubjects(subjectIds: readonly string[]) {
    return this.repository.getQuestionStatsForSubjects(subjectIds);
  }

  async deleteQuestions(scope: { subjectId?: Id; chapterId?: Id; topicId?: Id }) {
    // Use the strict read: catalog.repository.listQuestions() deliberately
    // swallows DB errors, and deleting with an empty question map would strand
    // attachments for rows that are about to be removed. Only read paths here;
    // the asset rows themselves are removed by the questions' FK cascade after
    // the delete succeeds.
    const storagePaths = await this.questionAssets.collectPathsForScope(scope);
    const deleted = await this.repository.deleteQuestions(scope);
    await this.removeStoragePaths(storagePaths);
    return deleted;
  }

  async createQuestion(input: QuestionWriteInput): Promise<CatalogQuestion> {
    await this.assertQuestionScopes([input]);
    return this.repository.createQuestion(input);
  }

  async createQuestions(inputs: QuestionWriteInput[]): Promise<CatalogQuestion[]> {
    await this.assertQuestionScopes(inputs);
    return this.repository.createQuestions(inputs);
  }

  async importBulk(input: Record<string, unknown>) {
    return this.repository.importBulk(input);
  }

  async updateQuestion(id: Id, input: QuestionUpdateInput): Promise<CatalogQuestion> {
    const existing = await this.repository.findQuestion(id);
    if (!existing) throw new NotFoundError('Question not found.');
    const chapterId = input.chapterId ?? existing.chapterId;
    const topicId = input.topicId ?? existing.topicId;
    if (input.chapterId !== undefined || input.topicId !== undefined) {
      await this.assertQuestionScopes([{ subjectId: existing.subjectId, chapterId, topicId }]);
    }
    return this.repository.updateQuestion(id, input);
  }

  async deleteQuestion(id: Id): Promise<void> {
    // Read the paths first but leave the asset row alone until the question is
    // gone; the FK cascade removes the row only on a successful delete.
    const assets = await this.questionAssets.get(id);
    await this.repository.deleteQuestion(id);
    await this.removeStoragePaths([assets.image?.path, assets.pdf?.path]);
  }

  /** Upload an image or PDF and connect it to a specific question. */
  async uploadQuestionAsset(
    questionId: Id,
    kind: 'image' | 'pdf',
    file: File,
  ): Promise<CatalogQuestion> {
    const question = await this.repository.findQuestion(questionId);
    if (!question) throw new NotFoundError('Question not found.');
    const uploaded =
      kind === 'image'
        ? await contentStorage.uploadImage(`questions/${questionId}`, file)
        : await contentStorage.uploadPdf(`questions/${questionId}`, file);
    const current = await this.questionAssets.get(questionId);
    const next = {
      ...current,
      [kind]: {
        path: uploaded.path,
        title: file.name,
        mimeType: uploaded.mimeType,
        sizeBytes: uploaded.sizeBytes,
      },
    };
    const previous = current[kind];
    await this.questionAssets.save(questionId, next);
    if (previous?.path) await contentStorage.remove(previous.path);

    const decorated = await this.decorateQuestions([question]);
    return assertFound(decorated[0], 'Question not found.');
  }

  async removeQuestionAsset(questionId: Id, kind: 'image' | 'pdf'): Promise<void> {
    const current = await this.questionAssets.get(questionId);
    const existing = current[kind];
    if (!existing) throw new NotFoundError('That question attachment does not exist.');
    delete current[kind];
    await this.questionAssets.save(questionId, current);
    await contentStorage.remove(existing.path);
  }

  /** Student callers only see chapters in their class scope; admins see all. */
  private async readScopeChapters(
    chapterId: Id,
    profile?: ProfileSnapshot,
    missingMessage = 'Chapter content not found.',
  ): Promise<string[] | undefined> {
    if (!profile || profile.role === 'admin') return undefined;
    const chapters = await this.allowedChapters(await this.studentCatalogScope(profile));
    const allowed = [...chapters.map((chapter) => chapter.id)];
    if (!allowed.includes(chapterId)) {
      throw new NotFoundError(missingMessage);
    }
    return allowed;
  }

  async listContents(chapterId: Id, profile?: ProfileSnapshot): Promise<ChapterContent[]> {
    const allowedChapters = await this.readScopeChapters(chapterId, profile);
    const rows = await this.repository.listContents(chapterId, allowedChapters);
    return Promise.all(
      rows.map(async (row) => ({
        id: row.id,
        chapterId: row.chapterId,
        folderId: row.folderId,
        title: row.title,
        kind: row.kind,
        url: (await contentStorage.signedUrl(row.storagePath)) ?? row.url,
        mimeType: row.mimeType,
        sizeBytes: row.sizeBytes,
        createdAt: row.createdAt,
      })),
    );
  }

  listFolders(chapterId: Id, profile?: ProfileSnapshot) {
    return this.readScopeChapters(chapterId, profile, 'Chapter content not found.').then(
      (allowedChapters) => this.repository.listFolders(chapterId, allowedChapters),
    );
  }

  async createFolder(chapterId: Id, name: string) {
    const chapter = await this.repository.findChapter(chapterId);
    if (!chapter) throw new NotFoundError('Chapter not found.');
    return this.repository.createFolder({ chapterId, name });
  }

  async updateFolder(id: Id, name: string) {
    const existing = await this.repository.findFolder(id);
    if (!existing) throw new NotFoundError('Content folder not found.');
    return this.repository.updateFolder(id, name);
  }

  async deleteFolder(id: Id): Promise<void> {
    const existing = await this.repository.findFolder(id);
    if (!existing) throw new NotFoundError('Content folder not found.');
    await this.repository.deleteFolder(id);
  }

  /** A file can only move to a folder that belongs to the same chapter. */
  private async resolveFolderForChapter(
    chapterId: Id,
    folderId: string | null | undefined,
  ): Promise<string | null> {
    if (!folderId) return null;
    const folder = await this.repository.findFolder(folderId);
    if (!folder || folder.chapterId !== chapterId) {
      throw new NotFoundError('Content folder not found in this chapter.');
    }
    return folder.id;
  }

  async moveContent(id: Id, folderId: string | null): Promise<ChapterContent> {
    const existing = await this.repository.findContent(id);
    if (!existing) throw new NotFoundError('Chapter content not found.');
    const targetFolderId = await this.resolveFolderForChapter(existing.chapterId, folderId);
    const moved = await this.repository.moveContent(id, targetFolderId);
    if (!moved) throw new NotFoundError('Chapter content not found.');
    return moved;
  }

  async createPdfContent(
    chapterId: Id,
    title: string,
    file: File,
    uploadedBy: string,
    folderId?: string,
  ): Promise<ChapterContent> {
    return this.createFileContent(chapterId, title, uploadedBy, 'pdf', folderId, () =>
      contentStorage.uploadPdf(chapterId, file),
    );
  }

  async createImageContent(
    chapterId: Id,
    title: string,
    file: File,
    uploadedBy: string,
    folderId?: string,
  ): Promise<ChapterContent> {
    return this.createFileContent(chapterId, title, uploadedBy, 'image', folderId, () =>
      contentStorage.uploadImage(chapterId, file),
    );
  }

  async createZipContent(
    chapterId: Id,
    title: string,
    file: File,
    uploadedBy: string,
    filename?: string,
    folderId?: string,
  ): Promise<ChapterContent> {
    return this.createFileContent(chapterId, title, uploadedBy, 'zip', folderId, () =>
      contentStorage.uploadZip(chapterId, file, filename),
    );
  }

  /** Shared upload + persist + rollback flow for chapter file content. */
  private async createFileContent(
    chapterId: Id,
    title: string,
    uploadedBy: string,
    kind: 'pdf' | 'image' | 'zip',
    folderId: string | undefined,
    upload: () => Promise<{ path: string; mimeType: string; sizeBytes: number }>,
  ): Promise<ChapterContent> {
    const targetFolderId = await this.resolveFolderForChapter(chapterId, folderId);
    const uploaded = await upload();
    try {
      return await this.repository.createContent({
        chapterId,
        folderId: targetFolderId,
        title,
        kind,
        storagePath: uploaded.path,
        mimeType: uploaded.mimeType,
        sizeBytes: uploaded.sizeBytes,
        uploadedBy,
      });
    } catch (error) {
      await contentStorage.remove(uploaded.path);
      throw error;
    }
  }

  /** Bytes plus headers for the authenticated, enrollment-gated download proxy. */
  async downloadContent(
    id: Id,
    profile?: ProfileSnapshot,
  ): Promise<{ title: string; mimeType: string; bytes: ArrayBuffer }> {
    let allowedChapters: string[] | undefined;
    if (profile && profile.role !== 'admin') {
      const chapters = await this.allowedChapters(await this.studentCatalogScope(profile));
      allowedChapters = [...chapters.map((chapter) => chapter.id)];
    }
    const content = await this.repository.findContent(id, allowedChapters);
    if (!content?.storagePath) {
      throw new NotFoundError('Chapter content not found.');
    }
    if (content.kind !== 'pdf' && content.kind !== 'zip') {
      throw new BadRequestError('Only PDF and ZIP content can be downloaded.');
    }
    const mimeType =
      content.mimeType ?? (content.kind === 'zip' ? 'application/zip' : 'application/pdf');
    return {
      title: content.title,
      mimeType,
      bytes: await contentStorage.download(content.storagePath),
    };
  }

  /** Resolve a one-hour capability link for private content listings. */
  async resolveSignedContent(
    token: string,
    profile?: ProfileSnapshot,
  ): Promise<{
    title: string;
    mimeType: string;
    bytes: ArrayBuffer;
  }> {
    const signed = await contentStorage.verifySignedUrl(token);
    if (!signed) throw new NotFoundError('This content link has expired.');
    await this.assertSignedContentAccess(signed.path, profile);
    return {
      title: signed.path.split('/').pop() ?? 'content',
      mimeType: signed.mimeType,
      bytes: await contentStorage.download(signed.path),
    };
  }

  /**
   * A signed URL identifies the file, not the viewer. Re-check the caller on
   * every request so a shared link cannot expose another student's submission
   * or a teacher file that is outside the caller's class or assignment target.
   */
  private async assertSignedContentAccess(path: string, profile?: ProfileSnapshot): Promise<void> {
    const [folder, resourceId] = path.split('/');
    if (folder === 'submissions') {
      if (!profile) throw new ForbiddenError('Sign in to open this submission file.');
      if (profile.role === 'admin') return;
      if (!resourceId || profile.id !== resourceId) {
        throw new ForbiddenError('You can only open your own submission files.');
      }
      return;
    }
    if (folder === 'assignments') {
      if (!resourceId) throw new NotFoundError('File not found.');
      if (!profile) throw new ForbiddenError('Verify your class access to open this file.');
      if (profile.role === 'admin') return;
      if (!profile.classId) throw new ForbiddenError('Select your class to open this file.');
      await this.getAssignable(resourceId, profile, undefined, {
        expectKind: 'file_assignment',
      });
    }
  }

  async createLinkContent(input: {
    chapterId: Id;
    title: string;
    kind: 'link' | 'note';
    url?: string;
    folderId?: string | null;
  }): Promise<ChapterContent> {
    const targetFolderId = await this.resolveFolderForChapter(input.chapterId, input.folderId);
    return this.repository.createContent({ ...input, folderId: targetFolderId });
  }

  async deleteContent(id: Id): Promise<void> {
    const existing = await this.repository.findContent(id);
    if (!existing) throw new NotFoundError('Chapter content not found.');
    await this.repository.deleteContent(id);
    await contentStorage.remove(existing.storagePath);
  }

  /**
   * Reused by progress/reporting callers. When topic summaries are supplied
   * the tree is narrowed to those topics; omitting them keeps the full tree.
   */
  async getSubjectTree(
    subjectId: Id,
    topicSummaries?: Array<{ id: Id; subjectId: Id }>,
    profile?: ProfileSnapshot,
  ): Promise<SubjectTree> {
    let visible: Set<string> | null = null;
    if (profile && profile.role !== 'admin') {
      const scope = await this.studentCatalogScope(profile);
      this.assertStudentSubject(scope, subjectId);
      const chapters = await this.allowedChapters(scope);
      visible = new Set(
        chapters.filter((chapter) => chapter.subjectId === subjectId).map((chapter) => chapter.id),
      );
    }
    let tree = assertFound(await this.repository.getSubjectTree(subjectId), 'Subject not found.');
    const visibleChapterIds = visible;
    if (visibleChapterIds) {
      tree = {
        ...tree,
        chapters: tree.chapters.filter((chapter) => visibleChapterIds.has(chapter.id)),
      };
    }
    if (!topicSummaries) return tree;
    const allowed = new Set(
      topicSummaries
        .filter((topic) => !topic.subjectId || topic.subjectId === subjectId)
        .map((topic) => topic.id),
    );
    return {
      ...tree,
      chapters: tree.chapters.map((chapter) => ({
        ...chapter,
        topics: chapter.topics.filter((topic) => allowed.has(topic.id)),
      })),
    };
  }

  /** Topic -> subject lookups for progress without adding a new HTTP route. */
  async listTopicSummaries(subjectIds?: Id[]): Promise<Array<{ id: Id; subjectId: Id }>> {
    return this.repository.listTopicSubjects(subjectIds);
  }

  /** Choose the subject available to the signed-in student's class. */
  async resolveSubject(profile?: ProfileSnapshot, requestedId?: Id): Promise<Subject | null> {
    if (requestedId) {
      const subject = await this.repository.findSubject(requestedId);
      if (!subject?.isActive) return null;
      if (profile && profile.role !== 'admin') {
        if (!profile.classId) return null;
        if (!(await this.repository.isSubjectAssigned(profile.classId, requestedId))) return null;
      }
      return subject;
    }
    if (profile?.classId) {
      const classSubjects = (await this.repository.listSubjects(profile.classId)).filter(
        (subject) => subject.isActive,
      );
      // A class may not have its subjects linked yet. Fall back to the active
      // catalog instead of silently resolving to the empty legacy bank.
      if (classSubjects.length > 0) return classSubjects[0];
    }
    const subjects = (await this.repository.listSubjects()).filter((subject) => subject.isActive);
    return subjects[0] ?? null;
  }

  async setClassroom(userId: Id, semesterId: Id, classId: Id): Promise<void> {
    const current = await this.repository.findUserClass(userId);
    if (current.classId && current.classId !== classId) {
      throw new ForbiddenError('Your class is already set. Contact an administrator to change it.');
    }

    const classroom = await this.repository.findClass(classId);
    if (!classroom?.isActive) {
      throw new NotFoundError('The selected class does not exist.');
    }
    if (classroom.semesterId !== semesterId) {
      throw new BadRequestError('That class does not belong to the selected semester.');
    }
    if (current.classId === classId) return;

    // Compare-and-set: two concurrent requests must not both pass the
    // one-time-choice check and let the later write silently win.
    const saved = await this.profiles.setClassroomIfUnset(userId, semesterId, classId);
    if (!saved) {
      throw new ConflictError('Your class was changed by another request. Reload and try again.');
    }
  }

  // ── Midterm exam periods ─────────────────────────────────────────────────────

  async listMidterms(semesterId?: Id, classId?: Id, profile?: ProfileSnapshot): Promise<Midterm[]> {
    let effectiveSemesterId = semesterId;
    if (profile && profile.role !== 'admin') {
      // Students must only see midterms for their own class. Ignore caller
      // supplied semester/class filters instead of trusting them for scoping.
      const classroom = profile.classId ? await this.repository.findClass(profile.classId) : null;
      if (!classroom) return [];
      effectiveSemesterId = classroom.semesterId;
    } else if (classId) {
      const classroom = await this.repository.findClass(classId);
      if (classroom) effectiveSemesterId = classroom.semesterId;
    }
    const rows = await this.midterms.list(effectiveSemesterId);
    return rows.sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
  }

  async createMidterm(input: midtermCreateType): Promise<Midterm> {
    const now = new Date().toISOString();
    const midterm: Midterm = {
      ...input,
      id: crypto.randomUUID(),
      createdAt: now,
      updatedAt: now,
    };
    await this.assertValidMidterm(midterm);
    try {
      const created = await this.midterms.create(midterm);
      if (created.isActive) {
        // Saving a current midterm retires the previous current one. Without
        // this, an older active row with a higher position keeps winning the
        // current-midterm selection on every student page.
        await this.midterms.deactivateOthers(created.semesterId, created.id);
      }
      return created;
    } catch (error) {
      if (isMidtermCodeConflict(error)) {
        throw new BadRequestError('A midterm with this code already exists in the semester.');
      }
      throw error;
    }
  }

  async updateMidterm(id: Id, patch: midtermUpdateType): Promise<Midterm> {
    const existing = await this.midterms.findById(id);
    if (!existing) throw new NotFoundError('Midterm not found.');
    const scopeChanged =
      (patch.semesterId !== undefined && patch.semesterId !== existing.semesterId) ||
      (patch.subjectIds !== undefined && !sameIdSet(patch.subjectIds, existing.subjectIds)) ||
      (patch.chapterIds !== undefined && !sameIdSet(patch.chapterIds, existing.chapterIds));
    if (scopeChanged && (await this.assignments.hasMidtermReference(id, true))) {
      throw new BadRequestError(
        'Move or delete the quizzes assigned to this midterm before changing its semester or scope.',
      );
    }
    const updated: Midterm = {
      ...existing,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    await this.assertValidMidterm(updated);
    try {
      const saved = await this.midterms.update(id, patch);
      if (saved.isActive) {
        await this.midterms.deactivateOthers(saved.semesterId, saved.id);
        return (await this.midterms.findById(id)) ?? saved;
      }
      return saved;
    } catch (error) {
      if (isMidtermCodeConflict(error)) {
        throw new BadRequestError('A midterm with this code already exists in the semester.');
      }
      throw error;
    }
  }

  async deleteMidterm(id: Id): Promise<void> {
    const existing = await this.midterms.findById(id);
    if (!existing) throw new NotFoundError('Midterm not found.');

    if (await this.assignments.hasMidtermReference(id)) {
      throw new BadRequestError(
        'Move or delete the quizzes assigned to this midterm before deleting it.',
      );
    }
    await this.midterms.delete(id);
  }

  private async assertValidMidterm(midterm: Midterm): Promise<void> {
    const semester = (await this.repository.listSemesters()).find(
      (item) => item.id === midterm.semesterId,
    );
    if (!semester?.isActive) {
      throw new BadRequestError('Choose an active semester for this midterm.');
    }
    if (midterm.isActive && midterm.subjectIds.length === 0) {
      throw new BadRequestError(
        'Choose at least one subject before making this the current midterm.',
      );
    }
    const subjects = await this.repository.listSubjects();
    const subjectIds = new Set(subjects.map((subject) => subject.id));
    if (midterm.subjectIds.some((id) => !subjectIds.has(id))) {
      throw new BadRequestError('One of the selected subjects does not exist.');
    }

    const chapters = await this.repository.findChaptersByIds(midterm.chapterIds);
    const requestedChapters = new Set(midterm.chapterIds);
    if (chapters.length !== requestedChapters.size) {
      throw new BadRequestError('One of the selected chapters does not exist.');
    }
    const subjectSet = new Set(midterm.subjectIds);
    if (chapters.some((chapter) => !subjectSet.has(chapter.subjectId))) {
      throw new BadRequestError('Add a chapter’s subject to this midterm before the chapter.');
    }
  }

  // ── Admin-created quiz assignments ───────────────────────────────────────────

  async listAssignments(): Promise<QuizAssignment[]> {
    return this.decorateAssignments(await this.assignments.list());
  }

  async listMyAssignments(profile: ProfileSnapshot, midtermId?: Id): Promise<QuizAssignment[]> {
    if (!profile.classId) return [];
    const current = await this.currentMidtermFor(await this.repository.findClass(profile.classId));
    // Students only see assignments from the current period (plus legacy
    // assignments with no period attached). Past periods stay admin-only.
    const visibleMidterms = current
      ? new Set([current.id])
      : await this.activeMidtermIdsForClass(profile.classId);
    if (midtermId && !visibleMidterms.has(midtermId)) {
      throw new NotFoundError('Midterm not found.');
    }
    const rows = (await this.assignments.list()).filter(
      (assignment) =>
        assignment.isActive &&
        assignment.classId === profile.classId &&
        (!assignment.midtermId || visibleMidterms.has(assignment.midtermId)) &&
        (!midtermId || assignment.midtermId === midtermId) &&
        // targetAll admits the class; otherwise only the explicit targets and
        // any legacy single-student target see the assignment.
        (assignment.targetAll
          ? !assignment.studentId || assignment.studentId === profile.id
          : assignment.studentId === profile.id ||
            (assignment.studentIds ?? []).includes(profile.id)) &&
        (assignmentKind(assignment.assignmentType) === 'file_assignment' ||
          !assignment.dueAt ||
          Date.parse(assignment.dueAt) >= Date.now()),
    );
    return this.decorateAssignments(rows, { studentView: true });
  }

  /** Resolves the scope of an assignment when a student starts it. */
  async getAssignable(
    id: Id,
    profile: ProfileSnapshot,
    midtermId?: Id,
    options: {
      allowExpired?: boolean;
      expectKind?: 'quiz' | 'file_assignment';
    } = {},
  ): Promise<QuizAssignment> {
    const assignment = await this.assignments.findById(id);
    if (!assignment?.isActive) {
      throw new NotFoundError('That quiz assignment is not available.');
    }
    const kind = assignmentKind(assignment.assignmentType);
    if (options.expectKind && kind !== options.expectKind) {
      throw new ForbiddenError(
        options.expectKind === 'file_assignment'
          ? 'That assignment does not accept file submissions.'
          : 'That file assignment cannot be started as a quiz.',
      );
    }
    if (!profile.classId || assignment.classId !== profile.classId) {
      throw new ForbiddenError('That quiz is not assigned to your class.');
    }
    // A supplied midtermId must match exactly, including an assignment with
    // no midterm link: otherwise visibility differs from listMyAssignments().
    if (midtermId && assignment.midtermId !== midtermId) {
      throw new ForbiddenError('That quiz belongs to a different midterm.');
    }
    if (assignment.midtermId) {
      const current = await this.currentMidtermFor(
        await this.repository.findClass(profile.classId),
      );
      const visibleMidterms = current
        ? new Set([current.id])
        : await this.activeMidtermIdsForClass(profile.classId);
      if (!visibleMidterms.has(assignment.midtermId)) {
        throw new ForbiddenError('That quiz belongs to a different midterm.');
      }
    }
    // Whole-class assignments (targetAll, the historic default) admit everyone
    // in the class. Otherwise only the explicit targets may start it.
    if (!assignment.targetAll) {
      const targets = new Set(assignment.studentIds ?? []);
      if (assignment.studentId) targets.add(assignment.studentId);
      if (!targets.has(profile.id)) {
        throw new ForbiddenError('That quiz is assigned to other students.');
      }
    }
    if (assignment.studentId && assignment.studentId !== profile.id && assignment.targetAll) {
      throw new ForbiddenError('That quiz is assigned to another student.');
    }
    if (assignment.dueAt && Date.parse(assignment.dueAt) < Date.now() && !options.allowExpired) {
      throw new BadRequestError(
        kind === 'file_assignment'
          ? 'The deadline for this assignment has passed.'
          : 'The deadline for this quiz has passed.',
      );
    }
    return assignment;
  }

  /**
   * Verifies the write-only assignment password. Called by every entry point
   * that opens an assignment (attempts and paper submissions), so the hash is
   * never trusted to a client.
   */
  async verifyAssignmentPassword(
    assignment: QuizAssignment,
    password: string | undefined,
  ): Promise<void> {
    if (!assignment.accessPasswordHash) return;
    const ok = password
      ? await Bun.password.verify(password, assignment.accessPasswordHash).catch(() => false)
      : false;
    if (!ok) throw new ForbiddenError('Incorrect assignment password. Ask your instructor.');
  }

  async createAssignment(actorId: Id, input: quizAssignmentCreateType): Promise<QuizAssignment> {
    const now = new Date().toISOString();
    const { accessPassword, ...fields } = input as quizAssignmentCreateType & {
      accessPassword?: string | null;
    };
    const source = fields as unknown as Record<string, unknown>;
    const accessPasswordHash = accessPassword ? await Bun.password.hash(accessPassword) : null;
    const assignment = {
      ...fields,
      description: input.description ?? '',
      classId: input.classId,
      midtermId: input.midtermId ?? null,
      studentId: input.studentId ?? null,
      subjectId: input.subjectId,
      chapterId: input.chapterId ?? null,
      topicIds: input.topicIds ?? [],
      questionCount: input.questionCount ?? 30,
      questionKinds: assignmentKinds(source.questionKinds),
      difficultyMode: assignmentDifficultyMode(source.difficultyMode),
      types: assignmentTypes(source.types),
      dueAt: input.dueAt ?? null,
      isActive: input.isActive ?? true,
      isMarked: input.isMarked !== false,
      targetAll: input.targetAll !== false,
      studentIds: input.studentIds ?? [],
      paperUploadEnabled: input.paperUploadEnabled ?? false,
      assignmentType: assignmentKind(input.assignmentType),
      maxAttempts:
        assignmentKind(input.assignmentType) === 'quiz' ? (input.maxAttempts ?? null) : null,
      instructionFilePath: null,
      instructionFileTitle: '',
      instructionFileMimeType: null,
      instructionFileSizeBytes: null,
      accessPasswordHash,
      requiresPassword: Boolean(accessPasswordHash),
      id: crypto.randomUUID(),
      createdAt: now,
      updatedAt: now,
      createdBy: actorId,
    } as QuizAssignment;
    await this.assertValidAssignment(assignment);
    const rows = await this.assignments.list();
    rows.push(assignment);
    await this.assignments.save(rows);
    return this.decorateSingleAssignment(assignment);
  }

  async updateAssignment(id: Id, patch: quizAssignmentUpdateType): Promise<QuizAssignment> {
    const rows = await this.assignments.list();
    const index = rows.findIndex((item) => item.id === id);
    const existing = rows[index];
    if (!existing) throw new NotFoundError('Quiz assignment not found.');
    const { accessPassword, ...rest } = patch as quizAssignmentUpdateType & {
      accessPassword?: string | null;
    };
    const source = rest as unknown as Record<string, unknown>;
    const previous = existing as unknown as Record<string, unknown>;
    // Omitting accessPassword keeps the stored hash; null or '' clears it.
    const accessPasswordHash = await this.resolveAccessPasswordHash(
      accessPassword,
      existing.accessPasswordHash,
    );
    const assignmentType = assignmentKind(
      source.assignmentType === undefined ? previous.assignmentType : source.assignmentType,
    );
    const maxAttempts = resolveAssignmentMaxAttempts(
      assignmentType,
      source.maxAttempts,
      existing.maxAttempts,
    );
    const updated = {
      ...existing,
      ...rest,
      accessPasswordHash,
      requiresPassword: Boolean(accessPasswordHash),
      studentId: patch.studentId === undefined ? existing.studentId : patch.studentId,
      chapterId: patch.chapterId === undefined ? existing.chapterId : patch.chapterId,
      dueAt: patch.dueAt === undefined ? existing.dueAt : patch.dueAt,
      topicIds: patch.topicIds ?? existing.topicIds,
      questionKinds: assignmentKinds(
        source.questionKinds === undefined ? previous.questionKinds : source.questionKinds,
      ),
      difficultyMode: assignmentDifficultyMode(
        source.difficultyMode === undefined ? previous.difficultyMode : source.difficultyMode,
      ),
      // Omitting `types` leaves the saved scope alone; null/[] means all styles.
      types: assignmentTypes(source.types === undefined ? previous.types : source.types),
      assignmentType,
      maxAttempts,
      paperUploadEnabled:
        patch.paperUploadEnabled === undefined
          ? existing.paperUploadEnabled
          : patch.paperUploadEnabled,
      updatedAt: new Date().toISOString(),
    } as QuizAssignment;
    await this.assertValidAssignment(updated);
    rows[index] = updated;
    await this.assignments.save(rows);
    return this.decorateSingleAssignment(updated);
  }

  async deleteAssignment(id: Id): Promise<void> {
    const rows = await this.assignments.list();
    const doomed = rows.find((item) => item.id === id);
    const remaining = rows.filter((item) => item.id !== id);
    if (remaining.length === rows.length) {
      throw new NotFoundError('Quiz assignment not found.');
    }
    const submissionPaths = await this.assignments.collectSubmissionPaths(id);
    await this.assignments.save(remaining);
    await this.removeStoragePaths([doomed?.instructionFilePath, ...submissionPaths]);
  }

  /** Direct lookup for callers (attempt limits) that must not use the list. */
  async findAssignment(id: Id): Promise<QuizAssignment | null> {
    return this.assignments.findById(id);
  }

  /** Teacher file for a file assignment; the old file is removed after the save. */
  async uploadInstructionFile(id: Id, file: File): Promise<QuizAssignment> {
    const rows = await this.assignments.list();
    const index = rows.findIndex((item) => item.id === id);
    const existing = rows[index];
    if (!existing) throw new NotFoundError('Assignment not found.');
    if (assignmentKind(existing.assignmentType) !== 'file_assignment') {
      throw new BadRequestError('Only file assignments hold a teacher file.');
    }
    const uploaded = await contentStorage.uploadAssignmentFile(`assignments/${existing.id}`, file);
    const updated: QuizAssignment = {
      ...existing,
      instructionFilePath: uploaded.path,
      instructionFileTitle: file.name,
      instructionFileMimeType: uploaded.mimeType,
      instructionFileSizeBytes: uploaded.sizeBytes,
      updatedAt: new Date().toISOString(),
    };
    try {
      rows[index] = updated;
      await this.assignments.save(rows);
    } catch (error) {
      await contentStorage.remove(uploaded.path);
      throw error;
    }
    await contentStorage.remove(existing.instructionFilePath);
    return this.decorateSingleAssignment(updated);
  }

  async removeInstructionFile(id: Id): Promise<QuizAssignment> {
    const rows = await this.assignments.list();
    const index = rows.findIndex((item) => item.id === id);
    const existing = rows[index];
    if (!existing) throw new NotFoundError('Assignment not found.');
    const previousPath = existing.instructionFilePath;
    if (!previousPath) throw new NotFoundError('This assignment has no teacher file.');
    const updated: QuizAssignment = {
      ...existing,
      instructionFilePath: null,
      instructionFileTitle: '',
      instructionFileMimeType: null,
      instructionFileSizeBytes: null,
      updatedAt: new Date().toISOString(),
    };
    rows[index] = updated;
    await this.assignments.save(rows);
    await contentStorage.remove(previousPath);
    return this.decorateSingleAssignment(updated);
  }

  private async decorateSingleAssignment(assignment: QuizAssignment): Promise<QuizAssignment> {
    const decorated = await this.decorateAssignments([assignment]);
    return assertFound(decorated[0], 'Quiz assignment not found.');
  }

  /** Omitting accessPassword keeps the stored hash; null or '' clears it. */
  private async resolveAccessPasswordHash(
    requested: string | null | undefined,
    storedHash: string | null | undefined,
  ): Promise<string | null> {
    if (requested === undefined) return storedHash ?? null;
    if (!requested) return null;
    return Bun.password.hash(requested);
  }

  private async assertValidAssignment(assignment: QuizAssignment): Promise<void> {
    const kind = assignmentKind(assignment.assignmentType);
    if (kind === 'file_assignment') {
      if (
        !assignment.dueAt ||
        Number.isNaN(Date.parse(assignment.dueAt)) ||
        Date.parse(assignment.dueAt) <= Date.now()
      ) {
        throw new BadRequestError('Choose a future expiry date and time for this file assignment.');
      }
      if (assignment.maxAttempts != null) {
        throw new BadRequestError('File assignments do not have a quiz attempt limit.');
      }
    }
    // The DTO permits 200 but the database check caps question_count at 100.
    // Quizzes only: a file assignment has no question scope to validate.
    if (
      kind === 'quiz' &&
      (!Number.isInteger(assignment.questionCount) ||
        assignment.questionCount < 1 ||
        assignment.questionCount > 100)
    ) {
      throw new BadRequestError('Choose between 1 and 100 questions for this quiz.');
    }
    const classroom = await this.repository.findClass(assignment.classId);
    if (!classroom?.isActive) {
      throw new BadRequestError('Choose an active class for this assignment.');
    }
    let midtermChapterIds: Set<string> | null = null;
    if (assignment.midtermId) {
      const midterm = (await this.midterms.list()).find((item) => item.id === assignment.midtermId);
      if (!midterm?.isActive) {
        throw new BadRequestError('Choose an active midterm for this quiz.');
      }
      if (midterm.semesterId !== classroom.semesterId) {
        throw new BadRequestError('That midterm belongs to a different semester than the class.');
      }
      if (midterm.subjectIds.length > 0 && !midterm.subjectIds.includes(assignment.subjectId)) {
        throw new BadRequestError('That subject is not part of the selected midterm.');
      }
      if (
        assignment.chapterId &&
        midterm.chapterIds.length > 0 &&
        !midterm.chapterIds.includes(assignment.chapterId)
      ) {
        throw new BadRequestError('That chapter is not part of the selected midterm.');
      }
      if (midterm.chapterIds.length > 0) midtermChapterIds = new Set(midterm.chapterIds);
    }
    const subject = await this.repository.findSubject(assignment.subjectId);
    if (!subject?.isActive) {
      throw new BadRequestError('Choose an active subject for this assignment.');
    }
    if (
      kind === 'quiz' &&
      !(await this.repository.isSubjectAssigned(assignment.classId, assignment.subjectId))
    ) {
      throw new BadRequestError('Assign this subject to the class before creating a quiz.');
    }
    const studentTargets = new Set(assignment.studentIds ?? []);
    if (assignment.studentId) studentTargets.add(assignment.studentId);
    if (!assignment.targetAll) {
      if (studentTargets.size === 0) {
        throw new BadRequestError(
          'Choose at least one student, or assign the quiz to the whole class.',
        );
      }
    }
    const studentClasses = await this.repository.findUserClasses([...studentTargets]);
    for (const studentId of studentTargets) {
      const student = studentClasses.get(studentId);
      if (!student || student.classId !== assignment.classId) {
        throw new BadRequestError('Every targeted student must belong to the selected class.');
      }
    }
    if (kind === 'quiz' && assignment.chapterId) {
      const chapter = await this.repository.findChapter(assignment.chapterId);
      if (!chapter || chapter.subjectId !== assignment.subjectId) {
        throw new BadRequestError('That chapter does not belong to the selected subject.');
      }
    }
    if (kind === 'quiz' && assignment.topicIds.length > 0) {
      // Load the subject's topics (not only the optional chapter filter) so
      // each topic's chapter can also be checked against the midterm scope.
      const topics = await this.repository.listTopics(undefined, assignment.subjectId);
      const byId = new Map(topics.map((topic) => [topic.id, topic]));
      for (const topicId of new Set(assignment.topicIds)) {
        const topic = byId.get(topicId);
        if (
          !topic ||
          (assignment.chapterId && topic.chapterId !== assignment.chapterId) ||
          (midtermChapterIds && !midtermChapterIds.has(topic.chapterId))
        ) {
          throw new BadRequestError('One of the selected topics is outside this quiz scope.');
        }
      }
    }
  }

  private async decorateQuestions(questions: CatalogQuestion[]): Promise<CatalogQuestion[]> {
    if (questions.length === 0) return [];
    const attachments = await this.questionAssets.listForQuestions(
      questions.map((item) => item.id),
    );
    const assetsById = new Map(attachments.map((entry) => [entry.questionId, entry.assets]));
    return Promise.all(
      questions.map(async (question) => {
        const attached = assetsById.get(question.id);
        return {
          ...question,
          imageUrl: attached?.image ? await contentStorage.signedUrl(attached.image.path) : null,
          attachmentUrl: attached?.pdf ? await contentStorage.signedUrl(attached.pdf.path) : null,
          attachmentTitle: attached?.pdf?.title ?? null,
        };
      }),
    );
  }

  private async decorateAssignments(
    rows: QuizAssignment[],
    options: { studentView?: boolean } = {},
  ): Promise<QuizAssignment[]> {
    if (rows.length === 0) return [];
    const targetedStudentIds = rows.flatMap((row) => (row.studentId ? [row.studentId] : []));
    const [classes, subjects, users, midterms] = await Promise.all([
      this.repository.listClasses(),
      this.repository.listSubjects(),
      // Only the targeted students are needed; never read the whole profile table.
      this.repository.listUserNames(targetedStudentIds),
      this.midterms.list(),
    ]);
    const classNames = new Map(classes.map((item) => [item.id, item.name]));
    const subjectNames = new Map(subjects.map((item) => [item.id, item.name]));
    const userNames = new Map(users.map((item) => [item.id, item.fullName]));
    const midtermNames = new Map(midterms.map((item) => [item.id, item.name]));
    return Promise.all(
      rows.map(async (row) => {
        // Password hash and storage keys are verification evidence only;
        // clients see the derived flag and a signed URL instead.
        const {
          accessPasswordHash,
          instructionFilePath,
          instructionFileMimeType,
          instructionFileSizeBytes,
          ...safe
        } = row;
        const kind = assignmentKind(row.assignmentType);
        const expired = Boolean(row.dueAt && Date.parse(row.dueAt) < Date.now());
        const includeInstruction =
          kind === 'file_assignment' &&
          Boolean(instructionFilePath) &&
          !(options.studentView && expired);
        return {
          ...safe,
          assignmentType: kind,
          maxAttempts: kind === 'quiz' ? (row.maxAttempts ?? null) : null,
          instructionFileUrl: includeInstruction
            ? await contentStorage.signedUrl(instructionFilePath)
            : null,
          instructionFileTitle: row.instructionFileTitle ?? '',
          topicIds: [...row.topicIds],
          studentIds: [...(row.studentIds ?? [])],
          types: assignmentTypes((row as { types?: unknown }).types),
          requiresPassword: Boolean(accessPasswordHash),
          className: classNames.get(row.classId),
          midtermName: row.midtermId ? midtermNames.get(row.midtermId) : undefined,
          subjectName: subjectNames.get(row.subjectId),
          studentName: row.studentId ? userNames.get(row.studentId) : undefined,
        };
      }),
    );
  }

  /** The active period for a class, using the same rule as quiz/practice scope. */
  private async currentMidtermFor(classroom: ClassRoom | null) {
    if (!classroom) return null;
    return selectCurrentMidterm(await this.midterms.list(classroom.semesterId));
  }

  /**
   * Single source of truth for student catalog reads. Class, semester and the
   * current midterm all come from the signed-in profile (or its class row);
   * request parameters can only narrow this set, never widen it.
   */
  private async studentCatalogScope(profile: ProfileSnapshot): Promise<StudentCatalogScope> {
    if (!profile.classId) {
      throw new ForbiddenError('Select your class to view catalog materials.');
    }
    const assigned = await this.repository.listSubjects(profile.classId);
    let subjectIds = new Set(
      assigned.filter((subject) => subject.isActive).map((subject) => subject.id),
    );
    const classroom = await this.repository.findClass(profile.classId);
    const midterm = await this.currentMidtermFor(classroom);
    if (midterm?.subjectIds.length) {
      const inMidterm = new Set(midterm.subjectIds);
      subjectIds = new Set([...subjectIds].filter((id) => inMidterm.has(id)));
    }
    return {
      classId: profile.classId,
      subjectIds,
      chapterIds: midterm?.chapterIds?.length ? new Set(midterm.chapterIds) : undefined,
    };
  }

  private async allowedChapters(scope: StudentCatalogScope): Promise<CatalogChapter[]> {
    const chapters = await this.repository.listChaptersInSubjects([...scope.subjectIds]);
    const chapterIds = scope.chapterIds;
    if (!chapterIds) return chapters;
    return chapters.filter((chapter) => chapterIds.has(chapter.id));
  }

  /** Generic 404 for every out-of-scope id, so existence is never revealed. */
  private assertStudentSubject(scope: StudentCatalogScope, subjectId: Id): void {
    if (!scope.subjectIds.has(subjectId)) throw new NotFoundError('Catalog item not found.');
  }

  /** Active midterms that belong to the student's class semester. */
  private async activeMidtermIdsForClass(classId: Id): Promise<Set<string>> {
    const classroom = await this.repository.findClass(classId);
    if (!classroom) return new Set();
    const midterms = (await this.midterms.list(classroom.semesterId)).filter(
      (midterm) => midterm.isActive,
    );
    return new Set(midterms.map((midterm) => midterm.id));
  }

  /** Reject question writes whose chapter/topic IDs do not match their parents. */
  private async assertQuestionScopes(
    inputs: Array<{ subjectId: Id; chapterId: Id; topicId: Id }>,
  ): Promise<void> {
    if (inputs.length === 0) return;
    const chapterIds = [...new Set(inputs.map((input) => input.chapterId))];
    // Two set-based reads for the whole batch instead of one pair per question.
    const [chapters, topics] = await Promise.all([
      this.repository.findChaptersByIds(chapterIds),
      this.repository.listTopicsInChapters(chapterIds),
    ]);
    const subjectByChapter = new Map(chapters.map((chapter) => [chapter.id, chapter.subjectId]));
    const topicIdsByChapter = new Map<string, Set<string>>();
    for (const topic of topics) {
      const ids = topicIdsByChapter.get(topic.chapterId) ?? new Set<string>();
      ids.add(topic.id);
      topicIdsByChapter.set(topic.chapterId, ids);
    }
    for (const input of inputs) {
      const subjectId = subjectByChapter.get(input.chapterId);
      if (!subjectId || subjectId !== input.subjectId) {
        throw new BadRequestError('That chapter does not belong to the selected subject.');
      }
      const topicIds = topicIdsByChapter.get(input.chapterId);
      if (!topicIds?.has(input.topicId)) {
        throw new BadRequestError('That topic does not belong to the selected chapter.');
      }
    }
  }

  private async collectContentPaths(chapterIds: Id[]): Promise<string[]> {
    const contents = await this.repository.listContentsInChapters([...new Set(chapterIds)]);
    return contents.flatMap((content) => (content.storagePath ? [content.storagePath] : []));
  }

  private async removeStoragePaths(paths: Array<string | null | undefined>): Promise<void> {
    const unique = [...new Set(paths.filter((path): path is string => Boolean(path)))];
    await Promise.all(unique.map((path) => contentStorage.remove(path)));
  }
}
