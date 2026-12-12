import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  type IProfileRepository,
  NotFoundError,
  type ProfileSnapshot,
  selectCurrentMidterm,
} from 'app-domain';
import type {
  CatalogChapter,
  CatalogQuestion,
  CatalogTopic,
  ChapterContent,
  ClassRoom,
  Midterm,
  MidtermCreateDTO,
  MidtermUpdateDTO,
  QuestionTypeValue,
  QuizAssignment,
  QuizAssignmentCreateDTO,
  QuizAssignmentUpdateDTO,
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

function assignmentDifficultyMode(value: unknown): DifficultyModeValue {
  return normalizeDifficultyMode(value) ?? 'mixed';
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
  classId: string;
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

  createSemester(input: { code: string; name: string; startsOn?: string; endsOn?: string }) {
    return this.repository.createSemester(input);
  }

  updateSemester(id: string, input: Parameters<CatalogRepository['updateSemester']>[1]) {
    return this.repository.updateSemester(id, input);
  }

  deleteSemester(id: string) {
    return this.repository.deleteSemester(id);
  }

  listClasses(semesterId?: string): Promise<ClassRoom[]> {
    return this.repository.listClasses(semesterId);
  }

  createClass(input: { code: string; name: string; semesterId: string }) {
    return this.repository.createClass(input);
  }

  updateClass(id: string, input: Parameters<CatalogRepository['updateClass']>[1]) {
    return this.repository.updateClass(id, input);
  }

  deleteClass(id: string) {
    return this.repository.deleteClass(id);
  }

  async listSubjects(classId?: string, profile?: ProfileSnapshot): Promise<Subject[]> {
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

  updateSubject(id: string, input: Parameters<CatalogRepository['updateSubject']>[1]) {
    return this.repository.updateSubject(id, input);
  }

  async deleteSubject(id: string): Promise<void> {
    const chapters = await this.repository.listChapters(id);
    const contentPaths = await this.collectContentPaths(chapters.map((chapter) => chapter.id));
    const assetPaths = await this.questionAssets.collectPathsForScope({ subjectId: id });
    await this.repository.deleteSubject(id);
    await this.removeStoragePaths([...contentPaths, ...assetPaths]);
  }

  assignSubject(classId: string, subjectId: string) {
    return this.repository.assignSubject(classId, subjectId);
  }

  unassignSubject(classId: string, subjectId: string) {
    return this.repository.unassignSubject(classId, subjectId);
  }

  async listChapters(
    subjectId: string | undefined,
    limit = 1_000,
    offset = 0,
    profile?: ProfileSnapshot,
  ): Promise<CatalogChapter[]> {
    if (profile && profile.role !== 'admin') {
      const scope = await this.studentCatalogScope(profile);
      if (subjectId) this.assertStudentSubject(scope, subjectId);
      const ids = subjectId ? [subjectId] : [...scope.subjectIds];
      const chapters = await this.repository.listChaptersInSubjects(ids, limit, offset);
      return scope.chapterIds
        ? chapters.filter((chapter) => scope.chapterIds!.has(chapter.id))
        : chapters;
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

  updateChapter(id: string, input: Parameters<CatalogRepository['updateChapter']>[1]) {
    return this.repository.updateChapter(id, input);
  }

  async deleteChapter(id: string): Promise<void> {
    const contentPaths = await this.collectContentPaths([id]);
    const assetPaths = await this.questionAssets.collectPathsForScope({ chapterId: id });
    await this.repository.deleteChapter(id);
    await this.removeStoragePaths([...contentPaths, ...assetPaths]);
  }

  async listTopics(
    chapterId?: string,
    subjectId?: string,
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
      const rows = chapterId
        ? await this.repository.listTopics(chapterId, undefined, limit, offset)
        : subjectId
          ? await this.repository.listTopics(undefined, subjectId, limit, offset)
          : await this.repository.listTopicsInChapters([...byId.keys()], limit, offset);
      return scope.chapterIds
        ? rows.filter((topic) => scope.chapterIds!.has(topic.chapterId))
        : rows;
    }
    return this.repository.listTopics(chapterId, subjectId, limit, offset);
  }

  createTopic(input: Parameters<CatalogRepository['createTopic']>[0]) {
    return this.repository.createTopic(input);
  }

  updateTopic(id: string, input: Parameters<CatalogRepository['updateTopic']>[1]) {
    return this.repository.updateTopic(id, input);
  }

  async deleteTopic(id: string): Promise<void> {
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

  async getQuestionStats(subjectId: string) {
    return this.repository.getQuestionStats(subjectId);
  }

  async deleteQuestions(scope: { subjectId?: string; chapterId?: string; topicId?: string }) {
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

  async updateQuestion(id: string, input: QuestionUpdateInput): Promise<CatalogQuestion> {
    const existing = await this.repository.findQuestion(id);
    if (!existing) throw new NotFoundError('Question not found.');
    const chapterId = input.chapterId ?? existing.chapterId;
    const topicId = input.topicId ?? existing.topicId;
    if (input.chapterId !== undefined || input.topicId !== undefined) {
      await this.assertQuestionScopes([{ subjectId: existing.subjectId, chapterId, topicId }]);
    }
    return this.repository.updateQuestion(id, input);
  }

  async deleteQuestion(id: string): Promise<void> {
    // Read the paths first but leave the asset row alone until the question is
    // gone; the FK cascade removes the row only on a successful delete.
    const assets = await this.questionAssets.get(id);
    await this.repository.deleteQuestion(id);
    await this.removeStoragePaths([assets.image?.path, assets.pdf?.path]);
  }

  /** Upload an image or PDF and connect it to a specific question. */
  async uploadQuestionAsset(
    questionId: string,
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

    const [decorated] = await this.decorateQuestions([question]);
    return decorated!;
  }

  async removeQuestionAsset(questionId: string, kind: 'image' | 'pdf'): Promise<void> {
    const current = await this.questionAssets.get(questionId);
    const existing = current[kind];
    if (!existing) throw new NotFoundError('That question attachment does not exist.');
    delete current[kind];
    await this.questionAssets.save(questionId, current);
    await contentStorage.remove(existing.path);
  }

  async listContents(chapterId: string, profile?: ProfileSnapshot): Promise<ChapterContent[]> {
    let allowedChapters: string[] | undefined;
    if (profile && profile.role !== 'admin') {
      const chapters = await this.allowedChapters(await this.studentCatalogScope(profile));
      allowedChapters = [...chapters.map((chapter) => chapter.id)];
      if (!allowedChapters.includes(chapterId)) {
        throw new NotFoundError('Chapter content not found.');
      }
    }
    const rows = await this.repository.listContents(chapterId, allowedChapters);
    return Promise.all(
      rows.map(async (row) => ({
        id: row.id,
        chapterId: row.chapterId,
        title: row.title,
        kind: row.kind,
        url: (await contentStorage.signedUrl(row.storagePath)) ?? row.url,
        mimeType: row.mimeType,
        sizeBytes: row.sizeBytes,
        createdAt: row.createdAt,
      })),
    );
  }

  async createPdfContent(
    chapterId: string,
    title: string,
    file: File,
    uploadedBy: string,
  ): Promise<ChapterContent> {
    return this.createFileContent(chapterId, title, uploadedBy, 'pdf', () =>
      contentStorage.uploadPdf(chapterId, file),
    );
  }

  async createImageContent(
    chapterId: string,
    title: string,
    file: File,
    uploadedBy: string,
  ): Promise<ChapterContent> {
    return this.createFileContent(chapterId, title, uploadedBy, 'image', () =>
      contentStorage.uploadImage(chapterId, file),
    );
  }

  async createZipContent(
    chapterId: string,
    title: string,
    file: File,
    uploadedBy: string,
    filename?: string,
  ): Promise<ChapterContent> {
    return this.createFileContent(chapterId, title, uploadedBy, 'zip', () =>
      contentStorage.uploadZip(chapterId, file, filename),
    );
  }

  /** Shared upload + persist + rollback flow for chapter file content. */
  private async createFileContent(
    chapterId: string,
    title: string,
    uploadedBy: string,
    kind: 'pdf' | 'image' | 'zip',
    upload: () => Promise<{ path: string; mimeType: string; sizeBytes: number }>,
  ): Promise<ChapterContent> {
    const uploaded = await upload();
    try {
      return await this.repository.createContent({
        chapterId,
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
    id: string,
    profile?: ProfileSnapshot,
  ): Promise<{ title: string; mimeType: string; bytes: ArrayBuffer }> {
    let allowedChapters: string[] | undefined;
    if (profile && profile.role !== 'admin') {
      const chapters = await this.allowedChapters(await this.studentCatalogScope(profile));
      allowedChapters = [...chapters.map((chapter) => chapter.id)];
    }
    const content = await this.repository.findContent(id, allowedChapters);
    if (!content || !content.storagePath) {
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
  async resolveSignedContent(token: string): Promise<{
    title: string;
    mimeType: string;
    bytes: ArrayBuffer;
  }> {
    const signed = await contentStorage.verifySignedUrl(token);
    if (!signed) throw new NotFoundError('This content link has expired.');
    return {
      title: signed.path.split('/').pop() ?? 'content',
      mimeType: signed.mimeType,
      bytes: await contentStorage.download(signed.path),
    };
  }

  async createLinkContent(input: {
    chapterId: string;
    title: string;
    kind: 'link' | 'note';
    url?: string;
  }): Promise<ChapterContent> {
    return this.repository.createContent(input);
  }

  async deleteContent(id: string): Promise<void> {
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
    subjectId: string,
    topicSummaries?: Array<{ id: string; subjectId: string }>,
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
    if (visible) {
      tree = { ...tree, chapters: tree.chapters.filter((chapter) => visible!.has(chapter.id)) };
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
  async listTopicSummaries(
    subjectIds?: string[],
  ): Promise<Array<{ id: string; subjectId: string }>> {
    const subjects =
      subjectIds ?? (await this.repository.listSubjects()).map((subject) => subject.id);
    const summaries: Array<{ id: string; subjectId: string }> = [];
    for (const subjectId of new Set(subjects)) {
      const tree = await this.getSubjectTree(subjectId);
      for (const chapter of tree.chapters) {
        for (const topic of chapter.topics) {
          summaries.push({ id: topic.id, subjectId });
        }
      }
    }
    return summaries;
  }

  /** Choose the subject available to the signed-in student's class. */
  async resolveSubject(profile?: ProfileSnapshot, requestedId?: string): Promise<Subject | null> {
    if (requestedId) {
      const subject = await this.repository.findSubject(requestedId);
      if (!subject || !subject.isActive) return null;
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

  async setClassroom(userId: string, semesterId: string, classId: string): Promise<void> {
    const current = await this.repository.findUserClass(userId);
    if (current.classId && current.classId !== classId) {
      throw new ForbiddenError('Your class is already set. Contact an administrator to change it.');
    }

    const classroom = await this.repository.findClass(classId);
    if (!classroom || !classroom.isActive) {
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

  async listMidterms(
    semesterId?: string,
    classId?: string,
    profile?: ProfileSnapshot,
  ): Promise<Midterm[]> {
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

  async createMidterm(input: MidtermCreateDTO): Promise<Midterm> {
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

  async updateMidterm(id: string, patch: MidtermUpdateDTO): Promise<Midterm> {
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

  async deleteMidterm(id: string): Promise<void> {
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
    if (!semester || !semester.isActive) {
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

    const chapters = await Promise.all(
      midterm.chapterIds.map((id) => this.repository.findChapter(id)),
    );
    if (chapters.some((chapter) => !chapter)) {
      throw new BadRequestError('One of the selected chapters does not exist.');
    }
    const subjectSet = new Set(midterm.subjectIds);
    if (chapters.some((chapter) => chapter && !subjectSet.has(chapter.subjectId))) {
      throw new BadRequestError('Add a chapter’s subject to this midterm before the chapter.');
    }
  }

  private async resolveDefaultMidtermId(classId: string): Promise<string | null> {
    const classroom = await this.repository.findClass(classId);
    if (!classroom) return null;
    const mids = await this.listMidterms(classroom.semesterId);
    return selectCurrentMidterm(mids)?.id ?? null;
  }

  // ── Admin-created quiz assignments ───────────────────────────────────────────

  async listAssignments(): Promise<QuizAssignment[]> {
    return this.decorateAssignments(await this.assignments.list());
  }

  async listMyAssignments(profile: ProfileSnapshot, midtermId?: string): Promise<QuizAssignment[]> {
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
        (!assignment.dueAt || Date.parse(assignment.dueAt) >= Date.now()),
    );
    return this.decorateAssignments(rows);
  }

  /** Resolves the scope of an assignment when a student starts it. */
  async getAssignable(
    id: string,
    profile: ProfileSnapshot,
    midtermId?: string,
  ): Promise<QuizAssignment> {
    const assignment = await this.assignments.findById(id);
    if (!assignment || !assignment.isActive) {
      throw new NotFoundError('That quiz assignment is not available.');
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
    if (assignment.dueAt && Date.parse(assignment.dueAt) < Date.now()) {
      throw new BadRequestError('The deadline for this quiz has passed.');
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
    if (!ok) throw new ForbiddenError('This quiz needs its access password.');
  }

  async createAssignment(actorId: string, input: QuizAssignmentCreateDTO): Promise<QuizAssignment> {
    const now = new Date().toISOString();
    const { accessPassword, ...fields } = input as QuizAssignmentCreateDTO & {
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
    return (await this.decorateAssignments([assignment]))[0]!;
  }

  async updateAssignment(id: string, patch: QuizAssignmentUpdateDTO): Promise<QuizAssignment> {
    const rows = await this.assignments.list();
    const index = rows.findIndex((item) => item.id === id);
    if (index < 0) throw new NotFoundError('Quiz assignment not found.');
    const existing = rows[index]!;
    const { accessPassword, ...rest } = patch as QuizAssignmentUpdateDTO & {
      accessPassword?: string | null;
    };
    const source = rest as unknown as Record<string, unknown>;
    const previous = existing as unknown as Record<string, unknown>;
    // Omitting accessPassword keeps the stored hash; null or '' clears it.
    const accessPasswordHash =
      accessPassword === undefined
        ? (existing.accessPasswordHash ?? null)
        : accessPassword
          ? await Bun.password.hash(accessPassword)
          : null;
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
      updatedAt: new Date().toISOString(),
    } as QuizAssignment;
    await this.assertValidAssignment(updated);
    rows[index] = updated;
    await this.assignments.save(rows);
    return (await this.decorateAssignments([updated]))[0]!;
  }

  async deleteAssignment(id: string): Promise<void> {
    const rows = await this.assignments.list();
    const remaining = rows.filter((item) => item.id !== id);
    if (remaining.length === rows.length) {
      throw new NotFoundError('Quiz assignment not found.');
    }
    await this.assignments.save(remaining);
  }

  private async assertValidAssignment(assignment: QuizAssignment): Promise<void> {
    // The DTO permits 200 but the database check caps question_count at 100.
    // Reject here so the API never forwards a value the database will refuse.
    if (
      !Number.isInteger(assignment.questionCount) ||
      assignment.questionCount < 1 ||
      assignment.questionCount > 100
    ) {
      throw new BadRequestError('Choose between 1 and 100 questions for this quiz.');
    }
    const classroom = await this.repository.findClass(assignment.classId);
    if (!classroom || !classroom.isActive) {
      throw new BadRequestError('Choose an active class for this assignment.');
    }
    let midtermChapterIds: Set<string> | null = null;
    if (assignment.midtermId) {
      const midterm = (await this.midterms.list()).find((item) => item.id === assignment.midtermId);
      if (!midterm || !midterm.isActive) {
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
    if (!subject || !subject.isActive) {
      throw new BadRequestError('Choose an active subject for this assignment.');
    }
    if (!(await this.repository.isSubjectAssigned(assignment.classId, assignment.subjectId))) {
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
    for (const studentId of studentTargets) {
      const student = await this.repository.findUserClass(studentId);
      if (student.classId !== assignment.classId) {
        throw new BadRequestError('Every targeted student must belong to the selected class.');
      }
    }
    if (assignment.chapterId) {
      const chapter = await this.repository.findChapter(assignment.chapterId);
      if (!chapter || chapter.subjectId !== assignment.subjectId) {
        throw new BadRequestError('That chapter does not belong to the selected subject.');
      }
    }
    if (assignment.topicIds.length > 0) {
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
    const assets = await this.questionAssets.list();
    return Promise.all(
      questions.map(async (question) => {
        const attached = assets[question.id];
        return {
          ...question,
          imageUrl: attached?.image ? await contentStorage.signedUrl(attached.image.path) : null,
          attachmentUrl: attached?.pdf ? await contentStorage.signedUrl(attached.pdf.path) : null,
          attachmentTitle: attached?.pdf?.title ?? null,
        };
      }),
    );
  }

  private async decorateAssignments(rows: QuizAssignment[]): Promise<QuizAssignment[]> {
    if (rows.length === 0) return [];
    const [classes, subjects, users, midterms] = await Promise.all([
      this.repository.listClasses(),
      this.repository.listSubjects(),
      this.repository.listUserNames(),
      this.midterms.list(),
    ]);
    const classNames = new Map(classes.map((item) => [item.id, item.name]));
    const subjectNames = new Map(subjects.map((item) => [item.id, item.name]));
    const userNames = new Map(users.map((item) => [item.id, item.fullName]));
    const midtermNames = new Map(midterms.map((item) => [item.id, item.name]));
    return rows.map((row) => {
      // The password hash is verification evidence only; clients see the flag.
      const { accessPasswordHash, ...safe } = row;
      return {
        ...safe,
        topicIds: [...row.topicIds],
        studentIds: [...(row.studentIds ?? [])],
        types: assignmentTypes((row as { types?: unknown }).types),
        requiresPassword: Boolean(accessPasswordHash),
        className: classNames.get(row.classId),
        midtermName: row.midtermId ? midtermNames.get(row.midtermId) : undefined,
        subjectName: subjectNames.get(row.subjectId),
        studentName: row.studentId ? userNames.get(row.studentId) : undefined,
      };
    });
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
    return scope.chapterIds
      ? chapters.filter((chapter) => scope.chapterIds!.has(chapter.id))
      : chapters;
  }

  /** Generic 404 for every out-of-scope id, so existence is never revealed. */
  private assertStudentSubject(scope: StudentCatalogScope, subjectId: string): void {
    if (!scope.subjectIds.has(subjectId)) throw new NotFoundError('Catalog item not found.');
  }

  /** Active midterms that belong to the student's class semester. */
  private async activeMidtermIdsForClass(classId: string): Promise<Set<string>> {
    const classroom = await this.repository.findClass(classId);
    if (!classroom) return new Set();
    const midterms = (await this.midterms.list(classroom.semesterId)).filter(
      (midterm) => midterm.isActive,
    );
    return new Set(midterms.map((midterm) => midterm.id));
  }

  /** Reject question writes whose chapter/topic IDs do not match their parents. */
  private async assertQuestionScopes(
    inputs: Array<{ subjectId: string; chapterId: string; topicId: string }>,
  ): Promise<void> {
    const chapters = new Map<string, Awaited<ReturnType<CatalogRepository['findChapter']>>>();
    const topics = new Map<string, Awaited<ReturnType<CatalogRepository['listTopics']>>>();
    for (const input of inputs) {
      if (!chapters.has(input.chapterId)) {
        chapters.set(input.chapterId, await this.repository.findChapter(input.chapterId));
      }
      const chapter = chapters.get(input.chapterId);
      if (!chapter || chapter.subjectId !== input.subjectId) {
        throw new BadRequestError('That chapter does not belong to the selected subject.');
      }
      if (!topics.has(input.chapterId)) {
        // Page explicitly: a single listTopics() call can be capped by
        // PostgREST and hide a valid topic in a very large chapter.
        const inChapter: Awaited<ReturnType<CatalogRepository['listTopics']>> = [];
        let offset = 0;
        while (true) {
          const page = await this.repository.listTopics(input.chapterId, undefined, 500, offset);
          inChapter.push(...page);
          if (page.length < 500) break;
          offset += 500;
        }
        topics.set(input.chapterId, inChapter);
      }
      const inChapter = topics.get(input.chapterId) ?? [];
      if (!inChapter.some((topic) => topic.id === input.topicId)) {
        throw new BadRequestError('That topic does not belong to the selected chapter.');
      }
    }
  }

  private async collectContentPaths(chapterIds: string[]): Promise<string[]> {
    const paths: string[] = [];
    for (const chapterId of new Set(chapterIds)) {
      const contents = await this.repository.listContents(chapterId);
      paths.push(
        ...contents.flatMap((content) => (content.storagePath ? [content.storagePath] : [])),
      );
    }
    return paths;
  }

  private async removeStoragePaths(paths: Array<string | null | undefined>): Promise<void> {
    const unique = [...new Set(paths.filter((path): path is string => Boolean(path)))];
    await Promise.all(unique.map((path) => contentStorage.remove(path)));
  }
}
