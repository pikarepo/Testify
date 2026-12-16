import { readFileSync } from 'node:fs';

export type TestRole = 'admin' | 'student';

export type TestIdentity = {
  id: string;
  role: TestRole;
  email: string;
  cookie?: string;
  headers: Record<string, string>;
};

export type TestFixtures = {
  semesterId: string;
  classId: string;
  className: string;
  subjectId: string;
  chapterId: string;
  topicId: string;
  midtermId: string;
  enrollmentCode: string;
  enrollmentCodeId: string;
  studentId: string;
};

export type TestIdentities = {
  admin?: TestIdentity;
  studentA?: TestIdentity;
  studentB?: TestIdentity;
  studentC?: TestIdentity;
  studentSessions: TestIdentity[];
  fixtures?: TestFixtures;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readString(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  return typeof value === 'string' && value.trim().length > 0 ? value : undefined;
}

function buildHeaders(
  cookie: string | undefined,
  token: string | undefined,
): Record<string, string> {
  const headers: Record<string, string> = {};

  if (cookie) {
    headers.Cookie = cookie;
  }

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  return headers;
}

function parseIdentity(value: unknown): TestIdentity | null {
  if (!isRecord(value)) {
    return null;
  }

  const id = readString(value, 'id');
  const roleValue = readString(value, 'role');
  const email = readString(value, 'email');
  const cookie = readString(value, 'cookie');

  if (!id || !email || (roleValue !== 'admin' && roleValue !== 'student')) {
    return null;
  }

  const headers = buildHeaders(cookie, undefined);

  if (Object.keys(headers).length === 0) {
    return null;
  }

  return { id, role: roleValue, email, cookie, headers };
}

function parseFixtures(value: unknown): TestFixtures | undefined {
  if (!isRecord(value)) {
    return undefined;
  }

  const semesterId = readString(value, 'semesterId');
  const classId = readString(value, 'classId');
  const className = readString(value, 'className') ?? '';
  const subjectId = readString(value, 'subjectId');
  const chapterId = readString(value, 'chapterId');
  const topicId = readString(value, 'topicId');
  const midtermId = readString(value, 'midtermId');
  const enrollmentCode = readString(value, 'enrollmentCode');
  const enrollmentCodeId = readString(value, 'enrollmentCodeId');
  const studentId = readString(value, 'studentId');

  if (
    !semesterId ||
    !classId ||
    !subjectId ||
    !chapterId ||
    !topicId ||
    !midtermId ||
    !enrollmentCode ||
    !enrollmentCodeId ||
    !studentId
  ) {
    return undefined;
  }

  return {
    semesterId,
    classId,
    className,
    subjectId,
    chapterId,
    topicId,
    midtermId,
    enrollmentCode,
    enrollmentCodeId,
    studentId,
  };
}

function readIdentitiesFile(path: string): { sessions: TestIdentity[]; fixtures?: TestFixtures } {
  const raw = readFileSync(path, 'utf8');
  const parsed: unknown = JSON.parse(raw);

  if (!isRecord(parsed) || !Array.isArray(parsed.sessions)) {
    throw new Error(`Invalid identities file: ${path}`);
  }

  const sessions: TestIdentity[] = [];

  for (const item of parsed.sessions) {
    const identity = parseIdentity(item);

    if (identity) {
      sessions.push(identity);
    }
  }

  return { sessions, fixtures: parseFixtures(parsed.fixtures) };
}

function identityFromEnv(
  prefix: string,
  fallbackId: string,
  role: TestRole,
): TestIdentity | undefined {
  const cookie = process.env[`${prefix}_COOKIE`]?.trim();
  const token = process.env[`${prefix}_TOKEN`]?.trim();

  if (!cookie && !token) {
    return undefined;
  }

  const email =
    process.env[`${prefix}_EMAIL`]?.trim() ?? `${prefix.toLowerCase()}@security-test.local`;

  return {
    id: fallbackId,
    role,
    email,
    cookie: cookie || undefined,
    headers: buildHeaders(cookie || undefined, token || undefined),
  };
}

function fixturesFromEnv(): TestFixtures | undefined {
  const semesterId = process.env.TEST_SEMESTER_ID?.trim();
  const classId = process.env.TEST_CLASS_ID?.trim();
  const subjectId = process.env.TEST_SUBJECT_ID?.trim();
  const chapterId = process.env.TEST_CHAPTER_ID?.trim();
  const topicId = process.env.TEST_TOPIC_ID?.trim();
  const midtermId = process.env.TEST_MIDTERM_ID?.trim();
  const enrollmentCode = process.env.TEST_ENROLLMENT_CODE?.trim();
  const enrollmentCodeId = process.env.TEST_ENROLLMENT_CODE_ID?.trim();
  const studentId = process.env.TEST_STUDENT_ID?.trim();

  if (
    !semesterId ||
    !classId ||
    !subjectId ||
    !chapterId ||
    !topicId ||
    !midtermId ||
    !enrollmentCode ||
    !enrollmentCodeId ||
    !studentId
  ) {
    return undefined;
  }

  return {
    semesterId,
    classId,
    className: process.env.TEST_CLASS_NAME?.trim() ?? '',
    subjectId,
    chapterId,
    topicId,
    midtermId,
    enrollmentCode,
    enrollmentCodeId,
    studentId,
  };
}

function loadIdentities(): TestIdentities {
  const filePath = process.env.SECURITY_TEST_IDENTITIES_FILE?.trim();
  let sessions: TestIdentity[] = [];
  let fixtures: TestFixtures | undefined;

  if (filePath) {
    const loaded = readIdentitiesFile(filePath);
    sessions = loaded.sessions;
    fixtures = loaded.fixtures;
  }

  const envAdmin = identityFromEnv('TEST_ADMIN', 'env-admin', 'admin');
  const envStudentA = identityFromEnv('TEST_STUDENT_A', 'env-student-a', 'student');
  const envStudentB = identityFromEnv('TEST_STUDENT_B', 'env-student-b', 'student');
  const envStudentC = identityFromEnv('TEST_STUDENT_C', 'env-student-c', 'student');

  const admin = envAdmin ?? sessions.find((item) => item.role === 'admin');
  const fileStudents = sessions.filter((item) => item.role === 'student');
  const studentA = envStudentA ?? fileStudents[0];
  const studentB = envStudentB ?? fileStudents[1];
  const studentC = envStudentC ?? fileStudents[2];
  const studentSessions = [...fileStudents];

  for (const identity of [envStudentA, envStudentB, envStudentC]) {
    if (identity) {
      studentSessions.push(identity);
    }
  }

  fixtures = fixturesFromEnv() ?? fixtures;

  return { admin, studentA, studentB, studentC, studentSessions, fixtures };
}

export const identities = loadIdentities();

export function hasAdminIdentity(): boolean {
  return identities.admin !== undefined;
}

export function hasStudentIdentities(): boolean {
  return identities.studentA !== undefined && identities.studentB !== undefined;
}

export function hasFixtures(): boolean {
  return identities.fixtures !== undefined;
}

export function requireAdmin(): TestIdentity {
  if (!identities.admin) {
    throw new Error(
      'Admin test identity is required. Set TEST_ADMIN_COOKIE or SECURITY_TEST_IDENTITIES_FILE.',
    );
  }

  return identities.admin;
}

export function requireStudentA(): TestIdentity {
  if (!identities.studentA) {
    throw new Error(
      'Student A test identity is required. Set TEST_STUDENT_A_COOKIE or SECURITY_TEST_IDENTITIES_FILE.',
    );
  }

  return identities.studentA;
}

export function requireStudentB(): TestIdentity {
  if (!identities.studentB) {
    throw new Error(
      'Student B test identity is required. Set TEST_STUDENT_B_COOKIE or SECURITY_TEST_IDENTITIES_FILE.',
    );
  }

  return identities.studentB;
}

export function requireFixtures(): TestFixtures {
  if (!identities.fixtures) {
    throw new Error(
      'Test fixtures are required. Provide SECURITY_TEST_IDENTITIES_FILE or TEST_* fixture environment variables.',
    );
  }

  return identities.fixtures;
}
