import {
  buildOverview,
  buildStudentList,
  buildStudentReport,
  ConflictError,
  NotFoundError,
  type AdminAttemptListItem,
  type AttemptSummary,
  type ClassOverview,
  type GradedResponse,
  type IAttemptRepository,
  type IProfileRepository,
  type IQuestionRepository,
  type IResponseRepository,
  type ProfileSnapshot,
  type ResponseFact,
  type StudentListItem,
  type StudentReport,
} from 'app-domain';
import type {
  AttemptListQueryDTO,
  ExportAttemptsQueryDTO,
  ExtendAttemptDTO,
  StudentListQueryDTO,
  VoidAttemptDTO,
} from 'app-shared';

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

export interface AttemptDetail {
  attempt: AttemptSummary;
  student: ProfileSnapshot | null;
  responses: GradedResponse[];
}

export class AnalyticsAppService {
  constructor(
    private readonly profiles: IProfileRepository,
    private readonly attempts: IAttemptRepository,
    private readonly responses: IResponseRepository,
    /** Category/topic lookup for report labels, backed by the live catalog. */
    private readonly categoryLookup: IQuestionRepository,
  ) {}

  async getOverview(): Promise<ClassOverview> {
    const [students, attempts, allResponses, categories] = await Promise.all([
      this.profiles.listStudents(),
      this.attempts.listAll(),
      this.responses.listAll(),
      this.categoryLookup.listCategories(),
    ]);
    return buildOverview({
      students,
      attempts: attempts.filter((attempt) => !attempt.voidedAt),
      responses: this.usableResponses(attempts, allResponses),
      categories,
    });
  }

  async listStudents(query: StudentListQueryDTO): Promise<{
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

    let items = buildStudentList({
      students,
      attempts: attempts.filter((attempt) => !attempt.voidedAt),
      responses: this.usableResponses(attempts, allResponses),
    });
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
  async listAllAttempts(query: AttemptListQueryDTO): Promise<{
    items: AdminAttemptListItem[];
    total: number;
    page: number;
    limit: number;
  }> {
    const [students, attempts] = await Promise.all([
      this.profiles.listStudents(),
      this.attempts.listAll(),
    ]);
    const studentById = new Map(students.map((student) => [student.id, student]));

    const items = this.scopedAttempts(attempts, query);
    const total = items.length;
    const start = (query.page - 1) * query.limit;
    return {
      items: items.slice(start, start + query.limit).map((attempt) => ({
        ...attempt,
        student: studentById.get(attempt.studentId) ?? null,
      })),
      total,
      page: query.page,
      limit: query.limit,
    };
  }

  /** One CSV row per attempt, using the same filters as the admin ledger. */
  async exportAttemptsCsv(query: ExportAttemptsQueryDTO): Promise<string> {
    const [students, attempts] = await Promise.all([
      this.profiles.listStudents(),
      this.attempts.listAll(),
    ]);
    const studentById = new Map(students.map((student) => [student.id, student]));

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
    ];

    const rows = this.scopedAttempts(attempts, query).map((attempt) => {
      const student = studentById.get(attempt.studentId);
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
      ];
    });

    return [header, ...rows]
      .map((row) => row.map((cell) => csvCell(cell)).join(','))
      .join('\r\n');
  }

  async getStudentReport(studentId: string): Promise<StudentReport> {
    const [student, attempts, allResponses, categories] = await Promise.all([
      this.profiles.findById(studentId),
      this.attempts.listByStudent(studentId),
      this.responses.listByStudent(studentId),
      this.categoryLookup.listCategories(),
    ]);

    if (!student) throw new NotFoundError('Student not found.');
    return buildStudentReport({
      student,
      categories,
      attempts: attempts.filter((attempt) => !attempt.voidedAt),
      responses: this.usableResponses(attempts, allResponses),
    });
  }

  async getAttemptDetail(attemptId: string): Promise<AttemptDetail> {
    const attempt = await this.attempts.findSummary(attemptId);
    if (!attempt) throw new NotFoundError('Attempt not found.');

    const [student, responses] = await Promise.all([
      this.profiles.findById(attempt.studentId),
      this.attempts.findResponses(attemptId),
    ]);

    return { attempt, student, responses };
  }

  async listStudentAttempts(studentId: string): Promise<AttemptSummary[]> {
    const student = await this.profiles.findById(studentId);
    if (!student) throw new NotFoundError('Student not found.');
    return this.attempts.listByStudent(studentId);
  }

  /**
   * Add time to a live attempt, e.g. after a network outage or approved accommodation.
   * The target expiry is derived from the attempt's own state, so repeating the same
   * request returns the existing extension instead of granting it twice.
   */
  async extendAttempt(
    attemptId: string,
    dto: ExtendAttemptDTO,
  ): Promise<AttemptSummary> {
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

  /** Voided attempts stay visible in history but are excluded from all analytics. */
  async voidAttempt(
    attemptId: string,
    dto: VoidAttemptDTO,
  ): Promise<AttemptSummary> {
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

  private scopedAttempts(
    attempts: AttemptSummary[],
    query: { studentId?: string; status?: AttemptSummary['status']; includeVoided: boolean },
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

  private usableResponses(
    attempts: AttemptSummary[],
    responses: ResponseFact[],
  ): ResponseFact[] {
    const ids = new Set(
      attempts
        .filter((attempt) => attempt.status === 'submitted' && !attempt.voidedAt)
        .map((attempt) => attempt.id),
    );
    return responses.filter((response) => ids.has(response.attemptId));
  }
}
