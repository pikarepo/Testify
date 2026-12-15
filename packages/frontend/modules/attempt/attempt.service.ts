import type {
  AttemptGrade,
  AttemptSummary,
  GradedResponse,
  QuestionSnapshot,
  SubmittedAnswer,
} from 'app-domain';
import type {
  dateTimeType,
  Id,
  QuestionTypeValue,
  saveProgressType,
  startAttemptType,
  submitAttemptType,
} from 'app-shared';
import { startAttemptDto } from 'app-shared';
import { type HttpRequestOptions, http } from '../../lib';
/** The start/active endpoints deliberately omit `correctOption`. */
export type StartedQuestion = Omit<QuestionSnapshot, 'correctOption'>;

export interface StartedAttempt {
  id: Id;
  startedAt: dateTimeType;
  expiresAt: dateTimeType;
  questionCount: number;
  remainingAttempts: number;
  draftAnswers: SubmittedAnswer[];
  /** Saved question position (0-based); absent on attempts saved by older clients. */
  currentIndex?: number;
  questions: StartedQuestion[];
}

export type SubmittedAttempt = AttemptGrade & { attemptId: Id };

export interface AttemptDetail {
  attempt: AttemptSummary;
  responses: GradedResponse[];
}

export interface SavedProgress {
  savedAt: dateTimeType;
  answeredCount: number;
}

/** `types` is the canonical style filter; the shared DTO does not know it yet. */
export interface StartAttemptInput extends startAttemptType {
  types?: QuestionTypeValue[];
}

/**
 * Validate with the shared schema, then re-attach `types` because Zod strips
 * unknown keys. Safe with both current and future versions of the DTO.
 */
export function parseStartAttemptInput(input: StartAttemptInput): StartAttemptInput {
  const parsed = startAttemptDto.parse(input);
  return {
    ...parsed,
    ...(input.types?.length ? { types: input.types } : {}),
  };
}

export class AttemptService {
  start(dto: StartAttemptInput): Promise<StartedAttempt> {
    return http.post<StartedAttempt>('/attempts', dto);
  }

  getActive(options?: HttpRequestOptions): Promise<StartedAttempt | null> {
    return http.get<StartedAttempt | null>('/attempts/active', options);
  }

  saveProgress(attemptId: Id, dto: saveProgressType): Promise<SavedProgress> {
    return http.put<SavedProgress>(`/attempts/${encodeURIComponent(attemptId)}/progress`, dto);
  }

  /** Quit a live attempt without grading it; it is voided for audit purposes. */
  abandon(attemptId: Id): Promise<AttemptSummary> {
    return http.post<AttemptSummary>(`/attempts/${encodeURIComponent(attemptId)}/abandon`, {});
  }

  submit(attemptId: Id, dto: submitAttemptType): Promise<SubmittedAttempt> {
    return http.post<SubmittedAttempt>(`/attempts/${encodeURIComponent(attemptId)}/submit`, dto);
  }

  /** Optional midterm scope; older APIs ignore the query param. */
  listMine(midtermId?: Id, options?: HttpRequestOptions): Promise<AttemptSummary[]> {
    const query = midtermId ? `?midtermId=${encodeURIComponent(midtermId)}` : '';
    return http.get<AttemptSummary[]>(`/attempts/my${query}`, options);
  }

  getById(attemptId: Id, options?: HttpRequestOptions): Promise<AttemptDetail> {
    return http.get<AttemptDetail>(`/attempts/${encodeURIComponent(attemptId)}`, options);
  }
}

/** Re-exported so consumers can reach the exact attempt payload contracts from the SDK root. */
export type {
  saveProgressType,
  startAttemptType,
  submitAttemptType,
  submittedAnswerType,
} from 'app-shared';

export const attemptService = new AttemptService();
