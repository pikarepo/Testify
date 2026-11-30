import type { ResponseFact } from '../analytics/analytics.types';
import type { AttemptSummary } from '../attempt/attempt.types';

/** Progress of one catalog subject, including subjects with no attempts yet. */
export interface SubjectProgress {
  subjectId: string;
  subjectName: string;
  attempts: number;
  questions: number;
  correct: number;
  accuracy: number;
  lastAttemptAt: string | null;
  weakestConcept: string | null;
}

/** Progress inside one exam period. */
export interface MidtermProgress {
  midtermId: string;
  midtermName: string;
  position: number;
  isActive: boolean;
  current: boolean;
  subjects: SubjectProgress[];
  attempts: number;
  accuracy: number;
}

export interface StudentProgress {
  /** Server-resolved semester from the signed-in profile; never request data. */
  readonly currentSemesterId: string | null;
  readonly currentSemesterName: string | null;
  currentMidtermId: string | null;
  currentMidtermName: string | null;
  midterms: MidtermProgress[];
  subjects: SubjectProgress[];
  totals: {
    attempts: number;
    questions: number;
    accuracy: number;
  };
}

export interface ProgressInputs {
  attempts: AttemptSummary[];
  responses: ResponseFact[];
  midterms: Array<{
    id: string;
    name: string;
    position: number;
    isActive: boolean;
    subjectIds: string[];
  }>;
  subjects: Array<{ id: string; name: string }>;
  /** Maps a response `categoryId` (topic id) to its catalog subject. */
  topics?: Array<{ id: string; subjectId: string }>;
  /** Resolved by the API from the profile/class; optional for older callers. */
  currentSemester?: { id: string; name: string | null } | null;
}
