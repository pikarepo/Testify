import type { JobKind } from 'agent-protocol';

export type JobStatus =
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

export type JobVisibility = 'catalog' | 'private';

/** Statuses that still occupy a concurrency slot. */
export const ACTIVE_JOB_STATUSES: readonly JobStatus[] = [
  'queued',
  'assigned',
  'running',
  'building',
  'verifying',
  'importing',
];

/** Statuses from which no further transition is possible. */
export const TERMINAL_JOB_STATUSES: readonly JobStatus[] = [
  'completed',
  'failed',
  'cancelled',
  'rejected',
  'expired',
];

export interface GenerationJobRecord {
  jobId: string;
  requestedByUserId: string;
  requesterRole: 'admin' | 'student';
  tokenId: string | null;
  kind: JobKind;
  visibility: JobVisibility;
  status: JobStatus;
  subject: string;
  chapterId: string | null;
  structure: unknown | null;
  instruction: string;
  sourceText: string | null;
  provider: string | null;
  model: string | null;
  agentId: string | null;
  attempts: number;
  maxAttempts: number;
  idempotencyKey: string | null;
  payloadSha256: string | null;
  questionCount: number | null;
  verificationIssues: string[];
  importResult: unknown | null;
  resultPayload: unknown | null;
  approvedByUserId: string | null;
  approvedAt: string | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface Actor {
  userId: string;
  role: 'admin' | 'student';
  tokenId?: string | null;
  ip?: string | null;
}

/** Health of the outbound Main -> Agent Server socket. */
export interface AgentBridgeStatus {
  configured: boolean;
  connected: boolean;
  url: string | null;
  agentId: string | null;
  lastMessageAt: string | null;
  activeJobs?: number;
}
