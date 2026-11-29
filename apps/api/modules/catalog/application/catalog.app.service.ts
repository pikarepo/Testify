import {
  BadRequestError,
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
import { AssignmentRepository } from '../infrastructure/assignment.repository';
import { CatalogRepository, assertFound } from '../infrastructure/catalog.repository';
import { contentStorage } from '../infrastructure/content-storage';
import { MidtermRepository } from '../infrastructure/midterm.repository';
import { QuestionAssetRepository } from '../infrastructure/question-asset.repository';

function isMidtermCodeConflict(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const value = error as { code?: unknown; message?: unknown };
  return (
    value.code === '23505' ||
    (typeof value.message === 'string' && value.message.includes('midterms_code_unique'))
  );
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
    for (const chapter of chapters) {
      await this.clearChapterFiles(chapter.id);
    }
    await this.repository.deleteSubject(id);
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
    await this.clearChapterFiles(id);
    await this.repository.deleteChapter(id);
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

  deleteTopic(id: string) {
    return this.repository.deleteTopic(id);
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
    // Read/write the asset map once, not once per question (the previous
    // implementation did 2 full JSON blob round trips for every deleted row).
    const questions = await this.repository.listQuestions(scope);
    const items = Array.isArray(questions) ? questions : questions.items;
    const assets = await this.questionAssets.list();
    const storagePaths: string[] = [];
    let changed = false;
    for (const question of items) {
      const attached = assets[question.id];
      if (!attached) continue;
      if (attached.image) storagePaths.push(attached.image.path);
      if (attached.pdf) storagePaths.push(attached.pdf.path);
      delete assets[question.id];
      changed = true;
    }
    if (changed) await this.questionAssets.saveAll(assets);
    await Promise.all(storagePaths.map((path) => contentStorage.remove(path)));
    return this.repository.deleteQuestions(scope);
  }

  createQuestion(input: Omit<CatalogQuestion, 'id'>) {
    return this.repository.createQuestion(input);
  }

  createQuestions(inputs: Array<Omit<CatalogQuestion, 'id'>>) {
    return this.repository.createQuestions(inputs);
  }

  async importBulk(input: Record<string, unknown>) {
    return this.repository.importBulk(input);
  }

  async updateQuestion(id: string, input: Partial<Omit<CatalogQuestion, 'id' | 'subjectId'>>) {
    return this.repository.updateQuestion(id, input);
  }

  async deleteQuestion(id: string): Promise<void> {
    const assets = await this.questionAssets.remove(id);
    await this.repository.deleteQuestion(id);
    await Promise.all([
      contentStorage.remove(assets?.image?.path),
      contentStorage.remove(assets?.pdf?.path),
    ]);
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
    await this.repository.setClassroom(userId, semesterId, classId);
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

    const assignments = await this.assignments.list();
    if (assignments.some((item) => item.midtermId === id)) {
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
    const rows = (await this.assignments.list()).filter(
      (assignment) =>
        assignment.isActive &&
        assignment.classId === profile.classId &&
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
    const assignment = (await this.assignments.list()).find((item) => item.id === id);
    if (!assignment || !assignment.isActive) {
      throw new NotFoundError('That quiz assignment is not available.');
    }
    if (!profile.classId || assignment.classId !== profile.classId) {
      throw new ForbiddenError('That quiz is not assigned to your class.');
    }
    if (midtermId && assignment.midtermId && assignment.midtermId !== midtermId) {
      throw new ForbiddenError('That quiz belongs to a different midterm.');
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
    const classroom = await this.repository.findClass(assignment.classId);
    if (!classroom || !classroom.isActive) {
      throw new BadRequestError('Choose an active class for this assignment.');
    }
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
      const topics = await this.repository.listTopics(
        assignment.chapterId ?? undefined,
        assignment.subjectId,
      );
      const allowed = new Set(topics.map((topic) => topic.id));
      if (assignment.topicIds.some((id) => !allowed.has(id))) {
        throw new BadRequestError('One of the selected topics is outside this quiz scope.');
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

  private async clearChapterFiles(chapterId: string): Promise<void> {
    const contents = await this.repository.listContents(chapterId);
    for (const content of contents) {
      await contentStorage.remove(content.storagePath);
    }
  }
}
