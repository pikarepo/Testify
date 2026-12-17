import type {
  AdminAttemptListItem,
  AttemptGrade,
  AttemptState,
  AttemptSummary,
  ClassOverview,
  GradedResponse,
  IAttemptRepository,
  IProfileRepository,
  IQuestionRepository,
  IResponseRepository,
  ProfileSnapshot,
  ResponseFact,
  StudentListItem,
  StudentProgress,
  StudentReport,
} from 'app-domain';
import {
  AnalyticsAggregate,
  Attempt,
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ProgressAggregate,
  reviewResponse,
  selectCurrentMidterm,
} from 'app-domain';
import type {
  attemptListQueryType,
  exportAttemptsQueryType,
  extendAttemptType,
  Id,
  reviewResponseType,
  studentListQueryType,
  studentProgressQueryType,
  voidAttemptType,
} from 'app-shared';
import type { CatalogAppService } from '../../catalog/application/catalog.app.service';

/**
 * Quote one CSV cell and neutralize spreadsheet formula injection. Names,
 * emails and void reasons are user-controlled; a cell starting with `=`, `+`,
 * `-`, `@`, a tab or a carriage return would otherwise be evaluated as a
 * formula when an instructor opens the export in Excel or Sheets.
 */
export function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

export interface AttemptDetail {
  attempt: AttemptSummary;
  student: ProfileSnapshot | null;
  responses: GradedResponse[];
}

export interface ReviewedAttemptResponse {
  attempt: AttemptSummary;
  response: GradedResponse;
}

/** The review body may carry the response selector; the shared DTO does not. */
type ReviewDecisionDTO = reviewResponseType & { questionId?: Id };

/** Collapse per-response grading fields into the CSV cell values. */
function summarizeResponses(responses: ResponseFact[]): {
  questionKind: string;
  gradingStatus: string;
  awardedMarks: number | '';
} {
  const questionKind = [
    ...new Set(
      responses
        .map((response) => response.questionKind)
        .filter((kind): kind is NonNullable<ResponseFact['questionKind']> => Boolean(kind)),
    ),
  ].join('|');
  const gradingStatus = [
    ...new Set(
      responses
        .map((response) => response.gradingStatus)
        .filter((status): status is NonNullable<ResponseFact['gradingStatus']> => Boolean(status)),
    ),
  ].join('|');
  const awardedMarks = responses.some((response) => response.awardedMarks !== undefined)
    ? responses.reduce((total, response) => total + (response.awardedMarks ?? 0), 0)
    : '';
  return { questionKind, gradingStatus, awardedMarks };
}

export class AnalyticsAppService {
  constructor(
    private readonly profiles: IProfileRepository,
    private readonly attempts: IAttemptRepository,
    private readonly responses: IResponseRepository,
    /** Category/topic lookup for report labels, backed by the live catalog. */
    private readonly categoryLookup: IQuestionRepository,
    /** Catalog-backed midterms, subjects and topics used by student progress. */
    private readonly catalog: CatalogAppService,
  ) {}

  async getOverview(): Promise<ClassOverview & { pendingReviewCount: number }> {
    const [students, attempts, allResponses, categories] = await Promise.all([
      this.profiles.listStudents(),
      this.attempts.listAll(),
      this.responses.listAll(),
      this.categoryLookup.listCategories(),
    ]);
    const responses = this.usableResponses(attempts, allResponses);
    const overview = AnalyticsAggregate.from({
      attempts: attempts.filter((attempt) => !attempt.voidedAt),
      responses,
      categories,
    }).overview(students) as ClassOverview & { pendingReviewCount?: number };
    // The domain overview already carries byQuestionKind; keep any domain
    // pending count and supply one for repositories/domain versions that predate it.
    return {
      ...overview,
      pendingReviewCount:
        overview.pendingReviewCount ??
        responses.filter((response) => response.gradingStatus === 'pending_review').length,
    };
  }

  async listStudents(query: studentListQueryType): Promise<{
    items: StudentListItem[];
    total: number;
    page: number;
    limit: number;
  }> {
    const [students, attempts, allResponses] = await Promise.all([
      this.profiles.listStudents(),
      this.attempts.listAll(),
      this.responses.listAll(),
    ]);

    let items = AnalyticsAggregate.from({
      attempts: attempts.filter((attempt) => !attempt.voidedAt),
      responses: this.usableResponses(attempts, allResponses),
    }).studentList(students);
    const search = query.search?.toLowerCase();
    if (search) {
      items = items.filter(
        (item) =>
          item.student.fullName.toLowerCase().includes(search) ||
          item.student.email.toLowerCase().includes(search),
      );
    }

    const total = items.length;
    const start = (query.page - 1) * query.limit;
    return {
      items: items.slice(start, start + query.limit),
      total,
      page: query.page,
      limit: query.limit,
    };
  }

  /** Whole-class attempt ledger; the instructor can filter to one student. */
  async listAllAttempts(query: attemptListQueryType): Promise<{
    items: AdminAttemptListItem[];
    total: number;
    page: number;
    limit: number;
  }> {
    const offset = (query.page - 1) * query.limit;
    // The ledger is a read model: filter, order, count and page in the database.
    const pageData = this.attempts.listPage
      ? await this.attempts.listPage({
          studentId: query.studentId,
          status: query.status,
          includeVoided: query.includeVoided,
          limit: query.limit,
          offset,
        })
      : await this.pageAttemptsInMemory(query, offset);
    const studentById = await this.studentsById(pageData.items);
    return {
      items: pageData.items.map((attempt) => ({
        ...attempt,
        student: studentById.get(attempt.studentId) ?? null,
      })),
      total: pageData.total,
      page: query.page,
      limit: query.limit,
    };
  }

  /** Fallback for repositories without a SQL page query. */
  private async pageAttemptsInMemory(
    query: attemptListQueryType,
    offset: number,
  ): Promise<{ items: AttemptSummary[]; total: number }> {
    const attempts = await this.attempts.listAll();
    const items = this.scopedAttempts(attempts, query);
    return { items: items.slice(offset, offset + query.limit), total: items.length };
  }

  /** Display names for the page's students only, never the whole table. */
  private async studentsById(attempts: AttemptSummary[]): Promise<Map<Id, ProfileSnapshot>> {
    const ids = [...new Set(attempts.map((attempt) => attempt.studentId))];
    if (ids.length === 0) return new Map();
    const students = this.profiles.listByIds
      ? await this.profiles.listByIds(ids)
      : await this.profiles.listStudents();
    return new Map(students.map((student) => [student.id, student]));
  }

  /** One CSV row per attempt, using the same filters as the admin ledger. */
  async exportAttemptsCsv(query: exportAttemptsQueryType): Promise<string> {
    const [students, attempts] = await Promise.all([
      this.profiles.listStudents(),
      this.attempts.listAll(),
    ]);
    const scoped = this.scopedAttempts(attempts, query);
    // The export only needs responses for the attempts it writes.
    const allResponses = await this.responsesForAttempts(scoped);
    const studentById = new Map(students.map((student) => [student.id, student]));
    const responsesByAttempt = new Map<string, ResponseFact[]>();
    for (const response of allResponses) {
      const list = responsesByAttempt.get(response.attemptId) ?? [];
      list.push(response);
      responsesByAttempt.set(response.attemptId, list);
    }

    const header = [
      'student_name',
      'student_email',
      'attempt_id',
      'status',
      'voided',
      'void_reason',
      'question_count',
      'correct_count',
      'wrong_count',
      'unanswered_count',
      'percentage',
      'duration_seconds',
      'started_at',
      'submitted_at',
      'expires_at',
      'extended_seconds',
      'question_kind',
      'grading_status',
      'awarded_marks',
    ];

    const rows = scoped.map((attempt) => {
      const student = studentById.get(attempt.studentId);
      // Response-level grading only exists on newer rows; legacy attempts get
      // empty cells rather than a broken export or synthetic values.
      const responses = responsesByAttempt.get(attempt.id) ?? [];
      const { questionKind, gradingStatus, awardedMarks } = summarizeResponses(responses);
      return [
        student?.fullName ?? '',
        student?.email ?? '',
        attempt.id,
        attempt.status,
        attempt.voidedAt ? 'yes' : 'no',
        attempt.voidReason ?? '',
        attempt.questionCount,
        attempt.correctCount,
        attempt.wrongCount,
        attempt.unansweredCount,
        attempt.percentage,
        attempt.durationSeconds,
        attempt.startedAt,
        attempt.submittedAt ?? '',
        attempt.expiresAt ?? '',
        attempt.extendedSeconds ?? 0,
        questionKind,
        gradingStatus,
        awardedMarks,
      ];
    });

    const lines = [header, ...rows].map((row) => row.map((cell) => csvCell(cell)).join(','));
    return lines.join('\r\n');
  }

  async getStudentReport(studentId: Id, midtermId?: Id): Promise<StudentReport> {
    const [student, attempts, allResponses, categories] = await Promise.all([
      this.profiles.findById(studentId),
      this.attempts.listByStudent(studentId),
      this.responses.listByStudent(studentId),
      this.categoryLookup.listCategories(),
    ]);

    if (!student) throw new NotFoundError('Student not found.');
    // A requested period narrows this student's own report. Unattributed
    // legacy attempts are left out rather than guessed into every period.
    const scopedAttempts = midtermId
      ? attempts.filter((attempt) => attempt.midtermId === midtermId)
      : attempts;
    return AnalyticsAggregate.from({
      categories,
      attempts: scopedAttempts.filter((attempt) => !attempt.voidedAt),
      responses: this.usableResponses(scopedAttempts, allResponses),
    }).studentReport(student);
  }

  /**
   * The signed-in student's own report. The current period is resolved from
   * the admin-configured catalog, so a query-string value cannot open a past
   * midterm. The request is only a fallback for classes with no active period.
   */
  async getMyReport(
    studentId: Id,
    profile: ProfileSnapshot,
    requestedMidtermId?: Id,
  ): Promise<StudentReport> {
    const midterms = await this.catalog.listMidterms(undefined, undefined, profile);
    const current = selectCurrentMidterm(midterms);
    return this.getStudentReport(studentId, current?.id ?? requestedMidtermId);
  }

  /** Signed-in student view; the profile scopes midterms to the student's class. */
  async getMyProgress(
    studentId: Id,
    profile: ProfileSnapshot,
    query: studentProgressQueryType,
  ): Promise<StudentProgress> {
    // The "me" route never honors a caller-supplied midterm. The domain selects
    // the active midterm from the catalog rows scoped to this student's class.
    return this.buildStudentProgress(studentId, profile, query, {
      honorMidtermFilter: false,
      restrictToCurrent: true,
    });
  }

  /** Admin view of one student, using that student's own catalog scope. */
  async getStudentProgress(
    studentId: Id,
    query: studentProgressQueryType,
    actor: ProfileSnapshot,
  ): Promise<StudentProgress> {
    // The route is admin-gated, but this endpoint reads another student's
    // private data, so the service fails closed if the actor is missing or
    // not an admin (including a role that could not be resolved).
    if (actor?.role !== 'admin') {
      throw new ForbiddenError('Administrator access is required for this action.');
    }
    const student = await this.profiles.findById(studentId);
    if (!student) throw new NotFoundError('Student not found.');
    return this.buildStudentProgress(studentId, student, query, {
      honorMidtermFilter: true,
      restrictToCurrent: false,
    });
  }

  private async buildStudentProgress(
    studentId: Id,
    profile: ProfileSnapshot,
    query: studentProgressQueryType,
    options: { honorMidtermFilter: boolean; restrictToCurrent: boolean },
  ): Promise<StudentProgress> {
    const subjectFilter = this.subjectFilter(query.subjectIds);
    const midtermFilter = options.honorMidtermFilter ? query.midtermId : undefined;
    const [attempts, allResponses, midterms, subjects, currentSemester] = await Promise.all([
      this.attempts.listByStudent(studentId),
      this.responses.listByStudent(studentId),
      // Passing the profile lets the catalog enforce the student's class scope
      // instead of trusting caller-supplied semester/class filters.
      this.catalog.listMidterms(undefined, undefined, profile),
      this.catalog.listSubjects(
        profile.role === 'admin' ? undefined : (profile.classId ?? undefined),
      ),
      this.resolveCurrentSemester(profile),
    ]);
    // The student's own view is locked to the admin-selected current period.
    // Past and unattributed attempts stay available to admins, not to students.
    const selfCurrent = options.restrictToCurrent ? selectCurrentMidterm(midterms) : null;
    const baseSubjects =
      selfCurrent && selfCurrent.subjectIds.length > 0
        ? subjects.filter((subject) => selfCurrent.subjectIds.includes(subject.id))
        : subjects;
    // Topic summaries pair each catalog topic with its owning subject without
    // exposing unscoped catalog topics to the progress builder.
    const progressTopics = await this.catalog.listTopicSummaries(
      baseSubjects.map((subject) => subject.id),
    );
    const topicToSubject = new Map(progressTopics.map((topic) => [topic.id, topic.subjectId]));
    const scopedAttempts = attempts.filter((attempt) => {
      if (selfCurrent && attempt.midtermId !== selfCurrent.id) return false;
      if (midtermFilter && attempt.midtermId && attempt.midtermId !== midtermFilter) {
        return false;
      }
      if (subjectFilter && attempt.subjectId && !subjectFilter.has(attempt.subjectId)) {
        return false;
      }
      return true;
    });
    const attemptIds = new Set(scopedAttempts.map((attempt) => attempt.id));
    const scopedResponses = allResponses.filter((response) => {
      if (!attemptIds.has(response.attemptId)) return false;
      if (midtermFilter && response.midtermId && response.midtermId !== midtermFilter) {
        return false;
      }
      const subjectId = topicToSubject.get(response.categoryId) ?? response.subjectId;
      if (subjectFilter && subjectId && !subjectFilter.has(subjectId)) return false;
      return true;
    });
    const scopedMidterms = selfCurrent
      ? midterms.filter((midterm) => midterm.id === selfCurrent.id)
      : midtermFilter
        ? midterms.filter((midterm) => midterm.id === midtermFilter)
        : midterms;
    const scopedSubjects = subjectFilter
      ? baseSubjects.filter((subject) => subjectFilter.has(subject.id))
      : baseSubjects;

    // With no attempts or no catalog rows the domain builder still produces a
    // well-formed payload with empty arrays/zeros.
    return ProgressAggregate.from({
      attempts: scopedAttempts,
      responses: scopedResponses,
      midterms: scopedMidterms,
      subjects: scopedSubjects,
      topics: progressTopics,
      currentSemester,
    }).studentProgress();
  }

  /**
   * The current semester is a server-side fact: `profile` comes from the auth
   * resolver, and the class fallback uses catalog APIs only. Request data never
   * participates in this resolution.
   */
  private async resolveCurrentSemester(
    profile: ProfileSnapshot,
  ): Promise<{ id: Id; name: string | null } | null> {
    let semesterId = profile.semesterId ?? null;
    if (!semesterId && profile.classId) {
      const classes = await this.catalog.listClasses();
      semesterId = classes.find((item) => item.id === profile.classId)?.semesterId ?? null;
    }
    if (!semesterId) return null;
    const semesters = await this.catalog.listSemesters();
    const name = semesters.find((item) => item.id === semesterId)?.name ?? null;
    return { id: semesterId, name };
  }

  /** `subjectIds` arrives as a comma-separated query string. */
  private subjectFilter(value: string | undefined): Set<string> | null {
    const ids = (value ?? '')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean);
    return ids.length > 0 ? new Set(ids) : null;
  }

  async getAttemptDetail(attemptId: Id): Promise<AttemptDetail> {
    const attempt = await this.attempts.findSummary(attemptId);
    if (!attempt) throw new NotFoundError('Attempt not found.');

    const [student, responses] = await Promise.all([
      this.profiles.findById(attempt.studentId),
      this.attempts.findResponses(attemptId),
    ]);

    return { attempt, student, responses };
  }

  async listStudentAttempts(studentId: Id): Promise<AttemptSummary[]> {
    const student = await this.profiles.findById(studentId);
    if (!student) throw new NotFoundError('Student not found.');
    return this.attempts.listByStudent(studentId);
  }

  /**
   * Add time to a live attempt, e.g. after a network outage or approved accommodation.
   * The target expiry is derived from the attempt's own state, so repeating the same
   * request returns the existing extension instead of granting it twice.
   */
  async extendAttempt(attemptId: Id, dto: extendAttemptType): Promise<AttemptSummary> {
    const attempt = await this.attempts.findSummary(attemptId);
    if (!attempt) throw new NotFoundError('Attempt not found.');
    if (attempt.voidedAt) throw new ConflictError('A voided attempt cannot be extended.');
    if (attempt.status !== 'in_progress') {
      throw new ConflictError('Only an in-progress attempt can be extended.');
    }

    const currentExpiryMs = attempt.expiresAt ? Date.parse(attempt.expiresAt) : Number.NaN;
    const currentExtendedSeconds = attempt.extendedSeconds ?? 0;
    const extensionMs = dto.minutes * 60_000;

    // Once an extension exists, `extendedSeconds` tells us where the pre-extension
    // expiry was. Computing an absolute target from that base makes retries with
    // the same request land on the same expiry rather than stacking the minutes.
    const base = Number.isFinite(currentExpiryMs)
      ? currentExtendedSeconds > 0
        ? currentExpiryMs - currentExtendedSeconds * 1_000
        : Math.max(Date.now(), currentExpiryMs)
      : Date.now();
    const targetMs = base + extensionMs;

    if (Number.isFinite(currentExpiryMs) && Math.abs(targetMs - currentExpiryMs) < 1_000) {
      return attempt;
    }

    const addedSeconds = Number.isFinite(currentExpiryMs)
      ? Math.max(0, Math.round((targetMs - currentExpiryMs) / 1_000))
      : dto.minutes * 60;
    const expiresAt = new Date(targetMs);

    const updated = await this.attempts.extend({
      attemptId,
      expiresAt,
      extendedSeconds: currentExtendedSeconds + addedSeconds,
    });
    if (!updated) {
      throw new ConflictError('The attempt changed while it was being extended. Try again.');
    }
    return updated;
  }

  /** Permanent admin delete of an attempt and its responses. */
  async deleteAttempt(attemptId: Id): Promise<void> {
    const attempt = await this.attempts.findSummary(attemptId);
    if (!attempt) throw new NotFoundError('Attempt not found.');
    const remove = this.attempts.delete;
    if (!remove) throw new ConflictError('This attempt cannot be deleted.');
    const deleted = await remove.call(this.attempts, attemptId);
    if (!deleted) throw new NotFoundError('Attempt not found.');
  }

  /** Voided attempts stay visible in history but are excluded from all analytics. */
  async voidAttempt(attemptId: Id, dto: voidAttemptType): Promise<AttemptSummary> {
    const attempt = await this.attempts.findSummary(attemptId);
    if (!attempt) throw new NotFoundError('Attempt not found.');
    if (attempt.voidedAt) throw new ConflictError('This attempt is already voided.');

    const updated = await this.attempts.markVoided({
      attemptId,
      voidedAt: new Date(),
      reason: dto.reason ?? null,
    });
    if (!updated) {
      throw new ConflictError('The attempt changed while it was being voided. Try again.');
    }
    return updated;
  }

  /**
   * Decide one written answer. The response is selected by `questionId`; when
   * omitted (older clients), a single pending answer is resolved automatically.
   */
  async reviewAttemptResponse(
    attemptId: Id,
    questionId: Id | undefined,
    dto: ReviewDecisionDTO,
  ): Promise<ReviewedAttemptResponse> {
    const stored = await this.attempts.findById(attemptId);
    if (!stored) throw new NotFoundError('Attempt not found.');

    const restored = Attempt.restore(await this.withGrade(stored));
    const state = restored.snapshot;
    const targetQuestionId = this.resolveReviewQuestion(state, questionId ?? dto.questionId);
    const reviewed = reviewResponse(
      state,
      targetQuestionId,
      dto.awardedMarks,
      dto.feedback ?? null,
    );
    const grade = reviewed.grade;
    if (!grade) {
      throw new ConflictError('The attempt grade could not be rebuilt. Reload and try again.');
    }

    const persisted = await this.attempts.updateResponseReview({
      attemptId,
      questionId: targetQuestionId,
      awardedMarks: dto.awardedMarks,
      feedback: dto.feedback ?? null,
    });
    if (!persisted) {
      throw new ConflictError('This response is no longer awaiting review. Reload and try again.');
    }

    // Keep the attempt totals in sync with the graded response so progress and
    // reports do not stay stale. Repositories without the optional write still
    // get the aggregate's recomputed summary in the response.
    const updatedSummary = await this.persistReviewSummary(attemptId, grade);
    const response =
      grade.responses.find((item) => item.questionId === targetQuestionId) ?? persisted;
    if (updatedSummary) return { attempt: updatedSummary, response };

    const base = await this.attempts.findSummary(attemptId);
    const attempt: AttemptSummary = {
      ...(base ?? this.summaryFromState(reviewed, grade)),
      correctCount: grade.correctCount,
      wrongCount: grade.wrongCount,
      unansweredCount: grade.unansweredCount,
      percentage: grade.percentage,
      pendingReviewCount: grade.pendingReviewCount,
    };
    return { attempt, response };
  }

  private resolveReviewQuestion(state: AttemptState, questionId: Id | undefined): string {
    const responses = state.grade?.responses ?? [];
    if (questionId) {
      const target = responses.find((response) => response.questionId === questionId);
      if (!target) throw new NotFoundError('The response to review was not found.');
      return questionId;
    }
    const pending = responses.filter((response) => response.gradingStatus === 'pending_review');
    const [onlyPending, ...others] = pending;
    if (!onlyPending) {
      throw new ConflictError('No response in this attempt is awaiting review.');
    }
    if (others.length > 0) {
      throw new BadRequestError('Specify questionId when several responses await review.');
    }
    return onlyPending.questionId;
  }

  /** Older stored attempts have no materialised grade; rebuild it from rows. */
  private async withGrade(state: AttemptState): Promise<AttemptState> {
    if (state.grade) return state;
    const responses = await this.attempts.findResponses(state.id);
    if (responses.length === 0) return state;
    const grade: AttemptGrade = {
      total: state.questions.length || responses.length,
      correctCount: 0,
      wrongCount: 0,
      unansweredCount: 0,
      pendingReviewCount: responses.filter((item) => item.gradingStatus === 'pending_review')
        .length,
      gradedCount: responses.filter((item) => item.gradingStatus !== 'pending_review').length,
      score: 0,
      percentage: 0,
      durationSeconds: state.submittedAt
        ? Math.max(0, Math.round((state.submittedAt.getTime() - state.startedAt.getTime()) / 1_000))
        : 0,
      concepts: [],
      difficulties: [],
      byQuestionKind: [],
      responses,
    };
    return { ...state, grade };
  }

  private summaryFromState(state: AttemptState, grade: AttemptGrade): AttemptSummary {
    return {
      id: state.id,
      studentId: state.studentId,
      status: state.status,
      questionCount: grade.total,
      correctCount: grade.correctCount,
      wrongCount: grade.wrongCount,
      unansweredCount: grade.unansweredCount,
      percentage: grade.percentage,
      pendingReviewCount: grade.pendingReviewCount,
      startedAt: state.startedAt.toISOString(),
      submittedAt: state.submittedAt?.toISOString() ?? null,
      durationSeconds: grade.durationSeconds,
    };
  }

  private async persistReviewSummary(
    attemptId: Id,
    grade: AttemptGrade,
  ): Promise<AttemptSummary | null> {
    if (!this.attempts.updateReviewSummary) return null;
    try {
      return await this.attempts.updateReviewSummary({
        attemptId,
        correctCount: grade.correctCount,
        wrongCount: grade.wrongCount,
        unansweredCount: grade.unansweredCount,
        score: grade.score,
        percentage: grade.percentage,
        pendingReviewCount: grade.pendingReviewCount,
      });
    } catch {
      // A database without the newer count columns must not undo a review
      // that has already been persisted.
      return null;
    }
  }

  private scopedAttempts(
    attempts: AttemptSummary[],
    query: { studentId?: Id; status?: AttemptSummary['status']; includeVoided: boolean },
  ): AttemptSummary[] {
    let items = attempts;
    if (query.studentId) {
      items = items.filter((attempt) => attempt.studentId === query.studentId);
    }
    if (query.status) {
      items = items.filter((attempt) => attempt.status === query.status);
    }
    if (!query.includeVoided) {
      items = items.filter((attempt) => !attempt.voidedAt);
    }
    return items;
  }

  /** Responses for known attempts only, when the repository can scope them. */
  private async responsesForAttempts(attempts: AttemptSummary[]): Promise<ResponseFact[]> {
    if (!this.responses.listByAttempts) return this.responses.listAll();
    return this.responses.listByAttempts(attempts.map((attempt) => attempt.id));
  }

  private usableResponses(attempts: AttemptSummary[], responses: ResponseFact[]): ResponseFact[] {
    const ids = new Set(
      attempts
        .filter((attempt) => attempt.status === 'submitted' && !attempt.voidedAt)
        .map((attempt) => attempt.id),
    );
    return responses.filter((response) => ids.has(response.attemptId));
  }
}
