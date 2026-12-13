import type {
  codeType,
  dateTimeType,
  Id,
  nameType,
  titleType,
  tokenType,
  urlInputType,
} from 'app-shared';
/**
 * HTTP contract for `/api/agent-bridge`. These mirror the JSON the API returns
 * (the repository maps database columns to camelCase). They live here, not in
 * `app-shared`, because they are a response shape rather than a request DTO.
 */

export type AgentJobKind = 'questions' | 'study_content';

export type AgentJobStatus =
  | 'queued'
  | 'assigned'
  | 'running'
  | 'building'
  | 'verifying'
  | 'pending_review'
  | 'approved'
  | 'rejected'
  | 'importing'
  | 'completed'
  | 'import_failed'
  | 'failed'
  | 'cancelled'
  | 'expired';

export interface AgentJob {
  jobId: Id;
  requestedByUserId: Id;
  requesterRole: 'admin' | 'student';
  tokenId: Id | null;
  kind: AgentJobKind;
  visibility: 'catalog' | 'private';
  status: AgentJobStatus;
  subject: nameType;
  chapterId: Id | null;
  instruction: string;
  provider: string | null;
  model: string | null;
  agentId: Id | null;
  attempts: number;
  maxAttempts: number;
  questionCount: number | null;
  verificationIssues: string[];
  errorMessage: string | null;
  createdAt: dateTimeType;
  updatedAt: dateTimeType;
  completedAt: dateTimeType | null;
}

export interface AgentStatus {
  configured: boolean;
  connected: boolean;
  url: urlInputType | null;
  agentId: Id | null;
  lastMessageAt: dateTimeType | null;
  activeJobs?: number;
}

export interface AgentPolicy {
  userJobsRequireApproval: boolean;
  minQuestionsPerJob: number;
  maxQuestionsPerJob: number;
  userMaxQuestionsPerJob: number;
  studentDailyJobQuota: number;
  adminDailyJobQuota: number;
  studentMaxConcurrentJobs: number;
  adminMaxConcurrentJobs: number;
  allowedProviders: string[];
  studentProviders: string[];
  maxPayloadChars: number;
}

export interface AgentToken {
  id: Id;
  userId: Id;
  name: nameType;
  tokenPrefix: string;
  scopes: string[];
  expiresAt: dateTimeType | null;
  revokedAt: dateTimeType | null;
  lastUsedAt: dateTimeType | null;
  createdAt: dateTimeType;
}

/** Returned once by create/rotate; the plaintext is never retrievable again. */
export interface IssuedAgentToken extends AgentToken {
  token: tokenType;
}

export interface AgentStructure {
  subject: nameType;
  midterm?: { code: codeType; name: nameType };
  chapters: {
    title: titleType;
    weight: number;
    topics: { title: titleType; weight: number; target: number }[];
  }[];
}

export interface CreateAgentJobInput {
  kind: AgentJobKind;
  subject: nameType;
  structure?: AgentStructure;
  chapterId?: Id;
  instruction: string;
  sourceText?: string;
  provider?: string;
  model?: string;
  maxAttempts?: number;
  idempotencyKey?: string;
  visibility?: 'catalog' | 'private';
}

export interface CreateAgentTokenInput {
  name: nameType;
  userId?: Id;
  scopes?: string[];
  expiresInDays?: number | null;
}
