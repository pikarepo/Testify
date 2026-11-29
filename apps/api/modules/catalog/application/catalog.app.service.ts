import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  type ProfileSnapshot,
} from 'app-domain';
import type {
  CatalogQuestion,
  ChapterContent,
  ClassRoom,
  Midterm,
  MidtermCreateDTO,
  MidtermUpdateDTO,
  QuizAssignment,
  QuizAssignmentCreateDTO,
  QuizAssignmentUpdateDTO,
  Semester,
  Subject,
  SubjectTree,
} from 'app-shared';
import { getSupabaseAdmin } from '../../../lib/supabase';
import { failOnDbError } from '../../../lib/supabase-errors';
import { AssignmentRepository } from '../infrastructure/assignment.repository';
import { CatalogRepository, assertFound } from '../infrastructure/catalog.repository';
import { contentStorage } from '../infrastructure/content-storage';
import { MidtermRepository } from '../infrastructure/midterm.repository';
import { QuestionAssetRepository } from '../infrastructure/question-asset.repository';

function sameIdSet(next: string[], current: string[]): boolean {
  const ids = new Set(current);
  const incoming = new Set(next);
  return ids.size === incoming.size && [...incoming].every((id) => ids.has(id));
}

function isMidtermCodeConflict(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  // failOnDbError wraps PostgREST errors in an AppError; the SQLSTATE is kept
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
    private readonly assignments = new AssignmentRepository(),
    private readonly questionAssets = new QuestionAssetRepository(),
    private readonly midterms = new MidtermRepository(),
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

  listSubjects(classId?: string): Promise<Subject[]> {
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

  listChapters(subjectId: string, limit = 1_000, offset = 0) {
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

  listTopics(chapterId?: string, subjectId?: string, limit = 1_000, offset = 0) {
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
    scope: Parameters<CatalogRepository['listQuestions']>[0] = {},
  ): Promise<CatalogQuestion[] | { items: CatalogQuestion[]; total: number; limit: number; offset: number }> {
    const result = await this.repository.listQuestions(scope);
    if (Array.isArray(result)) return this.decorateQuestions(result);
    return { ...result, items: await this.decorateQuestions(result.items) };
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

  async createQuestion(input: Omit<CatalogQuestion, 'id'>): Promise<CatalogQuestion> {
    await this.assertQuestionScopes([input]);
    return this.repository.createQuestion(input);
  }

  async createQuestions(inputs: Array<Omit<CatalogQuestion, 'id'>>): Promise<CatalogQuestion[]> {
    await this.assertQuestionScopes(inputs);
    return this.repository.createQuestions(inputs);
  }

  async importBulk(input: Record<string, unknown>) {
    return this.repository.importBulk(input);
  }

  async updateQuestion(
    id: string,
    input: Partial<Omit<CatalogQuestion, 'id' | 'subjectId'>>,
  ): Promise<CatalogQuestion> {
    const existing = await this.repository.findQuestion(id);
    if (!existing) throw new NotFoundError('Question not found.');
    const chapterId = input.chapterId ?? existing.chapterId;
    const topicId = input.topicId ?? existing.topicId;
    if (input.chapterId !== undefined || input.topicId !== undefined) {
      await this.assertQuestionScopes([
        { subjectId: existing.subjectId, chapterId, topicId },
      ]);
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

  async listContents(chapterId: string): Promise<ChapterContent[]> {
    const rows = await this.repository.listContents(chapterId);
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
    const uploaded = await contentStorage.uploadPdf(chapterId, file);
    try {
      return await this.repository.createContent({
        chapterId,
        title,
        kind: 'pdf',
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

  async createImageContent(
    chapterId: string,
    title: string,
    file: File,
    uploadedBy: string,
  ): Promise<ChapterContent> {
    const uploaded = await contentStorage.uploadImage(chapterId, file);
    try {
      return await this.repository.createContent({
        chapterId,
        title,
        kind: 'image',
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

  async getSubjectTree(subjectId: string): Promise<SubjectTree> {
    return assertFound(await this.repository.getSubjectTree(subjectId), 'Subject not found.');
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

  async setClassroom(
    userId: string,
    semesterId: string,
    classId: string,
  ): Promise<void> {
    const current = await this.repository.findUserClass(userId);
    if (current.classId && current.classId !== classId) {
      throw new ForbiddenError(
        'Your class is already set. Contact an administrator to change it.',
      );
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
    const { data, error } = await getSupabaseAdmin()
      .from('profiles')
      .update({ semester_id: semesterId, class_id: classId })
      .eq('id', userId)
      .is('class_id', null)
      .select('id')
      .maybeSingle<{ id: string }>();
    failOnDbError(error, 'Could not save your class selection.');
    if (!data) {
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
      const classroom = profile.classId
        ? await this.repository.findClass(profile.classId)
        : null;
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
      return await this.midterms.create(midterm);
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
      (patch.subjectIds !== undefined &&
        !sameIdSet(patch.subjectIds, existing.subjectIds)) ||
      (patch.chapterIds !== undefined &&
        !sameIdSet(patch.chapterIds, existing.chapterIds));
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
      return await this.midterms.update(id, patch);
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
    const mids = (await this.listMidterms(classroom.semesterId)).filter((item) => item.isActive);
    return mids[0]?.id ?? null;
  }

  // ── Admin-created quiz assignments ───────────────────────────────────────────

  async listAssignments(): Promise<QuizAssignment[]> {
    return this.decorateAssignments(await this.assignments.list());
  }

  async listMyAssignments(
    profile: ProfileSnapshot,
    midtermId?: string,
  ): Promise<QuizAssignment[]> {
    if (!profile.classId) return [];
    const visibleMidterms = await this.activeMidtermIdsForClass(profile.classId);
    const rows = (await this.assignments.list()).filter(
      (assignment) =>
        assignment.isActive &&
        assignment.classId === profile.classId &&
        (!assignment.midtermId || visibleMidterms.has(assignment.midtermId)) &&
        (!midtermId || assignment.midtermId === midtermId) &&
        (!assignment.studentId || assignment.studentId === profile.id) &&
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
      const visibleMidterms = await this.activeMidtermIdsForClass(profile.classId);
      if (!visibleMidterms.has(assignment.midtermId)) {
        throw new ForbiddenError('That quiz belongs to a different midterm.');
      }
    }
    if (assignment.studentId && assignment.studentId !== profile.id) {
      throw new ForbiddenError('That quiz is assigned to another student.');
    }
    if (assignment.dueAt && Date.parse(assignment.dueAt) < Date.now()) {
      throw new BadRequestError('The deadline for this quiz has passed.');
    }
    return assignment;
  }

  async createAssignment(
    actorId: string,
    input: QuizAssignmentCreateDTO,
  ): Promise<QuizAssignment> {
    const now = new Date().toISOString();
    const assignment: QuizAssignment = {
      ...input,
      description: input.description ?? '',
      classId: input.classId,
      midtermId: input.midtermId ?? null,
      studentId: input.studentId ?? null,
      subjectId: input.subjectId,
      chapterId: input.chapterId ?? null,
      topicIds: input.topicIds ?? [],
      questionCount: input.questionCount ?? 30,
      dueAt: input.dueAt ?? null,
      isActive: input.isActive ?? true,
      id: crypto.randomUUID(),
      createdAt: now,
      updatedAt: now,
      createdBy: actorId,
    };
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
    const updated: QuizAssignment = {
      ...rows[index]!,
      ...patch,
      studentId: patch.studentId === undefined ? rows[index]!.studentId : patch.studentId,
      chapterId: patch.chapterId === undefined ? rows[index]!.chapterId : patch.chapterId,
      dueAt: patch.dueAt === undefined ? rows[index]!.dueAt : patch.dueAt,
      topicIds: patch.topicIds ?? rows[index]!.topicIds,
      updatedAt: new Date().toISOString(),
    };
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
    if (assignment.studentId) {
      const student = await this.repository.findUserClass(assignment.studentId);
      if (student.classId !== assignment.classId) {
        throw new BadRequestError('That student does not belong to the selected class.');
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
    return rows.map((row) => ({
      ...row,
      topicIds: [...row.topicIds],
      className: classNames.get(row.classId),
      midtermName: row.midtermId ? midtermNames.get(row.midtermId) : undefined,
      subjectName: subjectNames.get(row.subjectId),
      studentName: row.studentId ? userNames.get(row.studentId) : undefined,
    }));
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
        ...contents.flatMap((content) =>
          content.storagePath ? [content.storagePath] : [],
        ),
      );
    }
    return paths;
  }

  private async removeStoragePaths(paths: Array<string | null | undefined>): Promise<void> {
    const unique = [...new Set(paths.filter((path): path is string => Boolean(path)))];
    await Promise.all(unique.map((path) => contentStorage.remove(path)));
  }
}
