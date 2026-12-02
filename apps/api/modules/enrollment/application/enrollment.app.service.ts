import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from 'app-domain';
import type {
  ClassEnrollmentCode,
  EnrollmentCodeCreateDTO,
  EnrollmentCodeUpdateDTO,
  VerifiedClassAccess,
} from 'app-shared';
import {
  type EnrollmentCodeRow,
  EnrollmentRepository,
  type ResolvedEnrollmentCode,
} from '../infrastructure/enrollment.repository';

/**
 * No 0/O/1/I: codes are read aloud and typed on phones. 32^8 combinations keep
 * guessing infeasible even before the verification route's rate limit.
 */
const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const CODE_BODY_LENGTH = 8;
const MAX_GENERATION_ATTEMPTS = 5;

function randomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_BODY_LENGTH));
  const body = [...bytes].map((byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join('');
  return `GQ-${body.slice(0, 4)}-${body.slice(4)}`;
}

function isUniqueViolation(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const value = error as { databaseCode?: unknown; code?: unknown; cause?: unknown };
  if (value.databaseCode === '23505' || value.code === '23505') return true;
  const cause = value.cause as { code?: unknown } | undefined;
  return cause?.code === '23505';
}

/** One message for every failure mode so codes cannot be probed for existence. */
const INVALID_CODE_MESSAGE =
  'That class enrollment code is not valid, has expired, or has reached its usage limit.';

export interface EnrollStudentInput {
  userId: string;
  classId: string;
  semesterId: string;
}

export class EnrollmentAppService {
  constructor(
    private readonly repository = new EnrollmentRepository(),
    private readonly enrollStudent?: (input: EnrollStudentInput) => Promise<void>,
  ) {}

  async list(classId?: string): Promise<ClassEnrollmentCode[]> {
    const [rows, names] = await Promise.all([
      this.repository.list(classId),
      this.repository.contextNames(),
    ]);
    return Promise.all(
      rows.map(async (row) => {
        const semesterId = await this.repository.findClassSemesterId(row.class_id);
        return this.toView(
          row,
          names.classes.get(row.class_id) ?? 'Class',
          semesterId ? (names.semesters.get(semesterId) ?? '') : '',
          semesterId ?? '',
        );
      }),
    );
  }

  async create(actorId: string, input: EnrollmentCodeCreateDTO): Promise<ClassEnrollmentCode> {
    const classroom = await this.repository.findClass(input.classId);
    if (!classroom || !classroom.isActive) {
      throw new BadRequestError('Choose an active class for this enrollment code.');
    }
    const semesterId = classroom.semesterId;
    const semester = await this.repository.findSemester(semesterId);
    const expiresAt = input.expiresAt ?? null;
    if (expiresAt && Date.parse(expiresAt) <= Date.now()) {
      throw new BadRequestError('Choose an expiry time in the future.');
    }

    let row: EnrollmentCodeRow;
    if (input.code) {
      const code = input.code.trim().toUpperCase();
      if (code.replace(/[^A-Z0-9]/g, '').length < 6) {
        throw new BadRequestError('Use at least 6 letters or digits in the code.');
      }
      try {
        row = await this.repository.create({
          classId: input.classId,
          code,
          label: input.label ?? '',
          expiresAt,
          maxUses: input.maxUses ?? null,
          createdBy: actorId,
        });
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new ConflictError('That enrollment code is already in use. Generate another.');
        }
        throw error;
      }
    } else {
      row = await this.generate(input, actorId);
    }

    return this.toView(row, classroom.name, semester?.name ?? '', semesterId);
  }

  private async generate(
    input: EnrollmentCodeCreateDTO,
    actorId: string,
  ): Promise<EnrollmentCodeRow> {
    for (let attempt = 0; attempt < MAX_GENERATION_ATTEMPTS; attempt += 1) {
      try {
        return await this.repository.create({
          classId: input.classId,
          code: randomCode(),
          label: input.label ?? '',
          expiresAt: input.expiresAt ?? null,
          maxUses: input.maxUses ?? null,
          createdBy: actorId,
        });
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
      }
    }
    throw new ConflictError('Could not generate a unique code. Try again.');
  }

  async update(id: string, input: EnrollmentCodeUpdateDTO): Promise<ClassEnrollmentCode> {
    const existing = await this.repository.findById(id);
    if (!existing) throw new NotFoundError('Enrollment code not found.');
    if (input.maxUses != null && input.maxUses < existing.use_count) {
      throw new BadRequestError(
        `This code has already been used ${existing.use_count} times; set a higher limit.`,
      );
    }
    if (input.expiresAt && Date.parse(input.expiresAt) <= Date.now() && input.isActive !== false) {
      throw new BadRequestError('An expiry in the past requires deactivating the code.');
    }
    const row = await this.repository.update(id, input);
    const classroom = await this.repository.findClass(row.class_id);
    const semester = classroom ? await this.repository.findSemester(classroom.semesterId) : null;
    return this.toView(
      row,
      classroom?.name ?? 'Class',
      semester?.name ?? '',
      classroom?.semesterId ?? '',
    );
  }

  async delete(id: string): Promise<void> {
    const existing = await this.repository.findById(id);
    if (!existing) throw new NotFoundError('Enrollment code not found.');
    await this.repository.delete(id);
  }

  /**
   * Student-facing verification. Resolves the code to its class, consumes one
   * use, and returns class information without ever echoing the code.
   */
  async verify(code: string): Promise<VerifiedClassAccess> {
    const resolved = await this.findRedeemable(code);
    if (!(await this.repository.consume(resolved.row.id))) {
      throw new ForbiddenError(INVALID_CODE_MESSAGE);
    }
    return this.toAccess(resolved);
  }

  /**
   * Account self-enrollment: a signed-in student with no class can use the
   * same admin-issued code. The code is consumed once and the profile is bound
   * to its class, after which the normal account middleware takes over.
   */
  async joinClass(userId: string, code: string): Promise<VerifiedClassAccess> {
    if (!this.enrollStudent) {
      throw new Error('The class enrollment handler is not configured.');
    }
    // Validate before writing the profile so an already-assigned student does
    // not burn a use. The atomic consume still caps concurrent new enrollments.
    const resolved = await this.findRedeemable(code);
    await this.enrollStudent({
      userId,
      classId: resolved.classroom.id,
      semesterId: resolved.classroom.semesterId,
    });
    if (!(await this.repository.consume(resolved.row.id))) {
      throw new ForbiddenError(INVALID_CODE_MESSAGE);
    }
    return this.toAccess(resolved);
  }

  /**
   * Per-request authorization for guest content reads. Deliberately does not
   * consume usage: a student who reloads the page (or downloads five files)
   * must not exhaust the class's code.
   */
  async resolveGuestAccess(code: string): Promise<VerifiedClassAccess> {
    // A guest who already verified keeps access until the code is revoked or
    // expires. The usage cap controls new enrollments, not the requests of
    // students who enrolled while the code was still redeemable.
    const resolved = await this.findValidCode(code, { enforceQuota: false });
    return this.toAccess(resolved);
  }

  private async findRedeemable(code: string): Promise<ResolvedEnrollmentCode> {
    return this.findValidCode(code, { enforceQuota: true });
  }

  private async findValidCode(
    code: string,
    options: { enforceQuota: boolean },
  ): Promise<ResolvedEnrollmentCode> {
    // Reject trivially short input before hitting the database.
    if (code.replace(/[^A-Za-z0-9]/g, '').length < 6) {
      throw new ForbiddenError(INVALID_CODE_MESSAGE);
    }
    const resolved = await this.repository.findByCode(code);
    if (!resolved) throw new ForbiddenError(INVALID_CODE_MESSAGE);

    const { row, classroom } = resolved;
    const now = Date.now();
    const usable =
      row.is_active &&
      classroom.isActive &&
      (!row.expires_at || Date.parse(row.expires_at) > now) &&
      (!options.enforceQuota || row.max_uses == null || row.use_count < row.max_uses);
    if (!usable) throw new ForbiddenError(INVALID_CODE_MESSAGE);
    return resolved;
  }

  private toAccess(resolved: ResolvedEnrollmentCode): VerifiedClassAccess {
    return {
      enrollmentCodeId: resolved.row.id,
      class: resolved.classroom,
      semester: resolved.semester,
      verifiedAt: new Date().toISOString(),
    };
  }

  private toView(
    row: EnrollmentCodeRow,
    className: string,
    semesterName: string,
    semesterId: string,
  ): ClassEnrollmentCode {
    return {
      id: row.id,
      classId: row.class_id,
      className,
      semesterId,
      semesterName,
      code: row.code,
      label: row.label,
      isActive: row.is_active,
      expiresAt: row.expires_at,
      maxUses: row.max_uses,
      useCount: row.use_count,
      remainingUses: row.max_uses == null ? null : Math.max(0, row.max_uses - row.use_count),
      createdBy: row.created_by,
      createdAt: row.created_at,
      lastUsedAt: row.last_used_at,
    };
  }
}
