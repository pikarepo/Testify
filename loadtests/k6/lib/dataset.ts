/**
 * The provisioned dataset (fixture ids + cookie sessions) is injected once by
 * the entrypoint so the rest of the suite never calls `open()` itself.
 *
 * `open()` is an init-context-only primitive and its path resolution has
 * changed across k6 versions, so there is exactly one call site in main.ts.
 */

export type SessionRole = 'admin' | 'student';

export interface Session {
  id: string;
  role: SessionRole;
  email: string;
  /** Full Cookie header minted by Better Auth test-utils. */
  cookie: string;
}

export interface Fixtures {
  semesterId?: string;
  classId?: string;
  className?: string;
  subjectId?: string;
  chapterId?: string;
  topicId?: string;
  midtermId?: string;
  enrollmentCode?: string;
  enrollmentCodeId?: string;
  /** A provisioned student id, for admin drill-down read coverage. */
  studentId?: string;
}

export interface DatasetMeta {
  generatedAt?: string;
  generatedBy?: string;
  target?: string;
  studentCount?: number;
  examMaxAttempts?: number;
}

export interface Dataset {
  meta: DatasetMeta;
  fixtures: Fixtures;
  sessions: Session[];
}

const EMPTY_DATASET: Dataset = {
  meta: {},
  fixtures: {},
  sessions: [],
};

let current: Dataset = EMPTY_DATASET;

export function setDataset(next: unknown): void {
  if (!next || typeof next !== 'object') {
    current = EMPTY_DATASET;
    return;
  }

  const candidate = next as Partial<Dataset>;
  current = {
    meta: candidate.meta && typeof candidate.meta === 'object' ? candidate.meta : {},
    fixtures:
      candidate.fixtures && typeof candidate.fixtures === 'object' ? candidate.fixtures : {},
    sessions: Array.isArray(candidate.sessions) ? candidate.sessions : [],
  };
}

export function dataset(): Dataset {
  return current;
}

export function fixtures(): Fixtures {
  return current.fixtures;
}

export function sessionsFor(role: SessionRole): Session[] {
  return current.sessions.filter((session) => session && session.role === role);
}

/** Every student session, for callers that want to spread load over identities. */
export function studentSessions(): Session[] {
  return sessionsFor('student');
}
