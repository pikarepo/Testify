import type {
  AttemptGrade,
  AttemptSummary,
  GradedResponse,
  QuestionSnapshot,
  SubmittedAnswer,
} from 'app-domain';
import {
  type QuestionTypeValue,
  type SaveProgressDTO,
  type StartAttemptDTO,
  StartAttemptDTOSchema,
  type SubmitAttemptDTO,
} from 'app-shared';
import { http, type HttpRequestOptions } from '../../lib';

/** The start/active endpoints deliberately omit `correctOption`. */
export type StartedQuestion = Omit<QuestionSnapshot, 'correctOption'>;

export interface StartedAttempt {
  id: string;
  startedAt: string;
  expiresAt: string;
  questionCount: number;
  remainingAttempts: number;
  draftAnswers: SubmittedAnswer[];
  questions: StartedQuestion[];
}

export type SubmittedAttempt = AttemptGrade & { attemptId: string };

export interface AttemptDetail {
  attempt: AttemptSummary;
  responses: GradedResponse[];
}

export interface SavedProgress {
  savedAt: string;
  answeredCount: number;
}

/** `types` is the canonical style filter; the shared DTO does not know it yet. */
export interface StartAttemptInput extends StartAttemptDTO {
  types?: QuestionTypeValue[];
}

/**
 * Validate with the shared schema, then re-attach `types` because Zod strips
 * unknown keys. Safe with both current and future versions of the DTO.
 */
export function parseStartAttemptInput(input: StartAttemptInput): StartAttemptInput {
  const parsed = StartAttemptDTOSchema.parse(input);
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

  saveProgress(attemptId: string, dto: SaveProgressDTO): Promise<SavedProgress> {
    return http.put<SavedProgress>(`/attempts/${encodeURIComponent(attemptId)}/progress`, dto);
  }

  /** Quit a live attempt without grading it; it is voided for audit purposes. */
  abandon(attemptId: string): Promise<AttemptSummary> {
    return http.post<AttemptSummary>(`/attempts/${encodeURIComponent(attemptId)}/abandon`, {});
  }

  submit(attemptId: string, dto: SubmitAttemptDTO): Promise<SubmittedAttempt> {
    return http.post<SubmittedAttempt>(`/attempts/${encodeURIComponent(attemptId)}/submit`, dto);
  }

  /** Optional midterm scope; older APIs ignore the query param. */
  listMine(midtermId?: string, options?: HttpRequestOptions): Promise<AttemptSummary[]> {
    const query = midtermId ? `?midtermId=${encodeURIComponent(midtermId)}` : '';
    return http.get<AttemptSummary[]>(`/attempts/my${query}`, options);
  }

  getById(attemptId: string, options?: HttpRequestOptions): Promise<AttemptDetail> {
    return http.get<AttemptDetail>(`/attempts/${encodeURIComponent(attemptId)}`, options);
  }
}

/** Re-exported so consumers can reach the exact attempt payload contracts from the SDK root. */
export type {
  SaveProgressDTO,
  StartAttemptDTO,
  SubmitAttemptDTO,
  SubmittedAnswerDTO,
} from 'app-shared';

export const attemptService = new AttemptService();
