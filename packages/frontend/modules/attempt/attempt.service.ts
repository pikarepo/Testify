import type {
  AttemptGrade,
  AttemptSummary,
  GradedResponse,
  QuestionSnapshot,
  SubmittedAnswer,
} from 'app-domain';
import type { SaveProgressDTO, StartAttemptDTO, SubmitAttemptDTO } from 'app-shared';
import { http } from '../../lib';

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

export class AttemptService {
  start(dto: StartAttemptDTO): Promise<StartedAttempt> {
    return http.post<StartedAttempt>('/attempts', dto);
  }

  getActive(): Promise<StartedAttempt | null> {
    return http.get<StartedAttempt | null>('/attempts/active');
  }

  saveProgress(attemptId: string, dto: SaveProgressDTO): Promise<SavedProgress> {
    return http.put<SavedProgress>(
      `/attempts/${encodeURIComponent(attemptId)}/progress`,
      dto,
    );
  }

  /** Quit a live attempt without grading it; it is voided for audit purposes. */
  abandon(attemptId: string): Promise<AttemptSummary> {
    return http.post<AttemptSummary>(
      `/attempts/${encodeURIComponent(attemptId)}/abandon`,
      {},
    );
  }

  submit(attemptId: string, dto: SubmitAttemptDTO): Promise<SubmittedAttempt> {
    return http.post<SubmittedAttempt>(
      `/attempts/${encodeURIComponent(attemptId)}/submit`,
      dto,
    );
  }

  listMine(): Promise<AttemptSummary[]> {
    return http.get<AttemptSummary[]>('/attempts/my');
  }

  getById(attemptId: string): Promise<AttemptDetail> {
    return http.get<AttemptDetail>(`/attempts/${encodeURIComponent(attemptId)}`);
  }
}

export const attemptService = new AttemptService();
