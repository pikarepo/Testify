import type { JobSpec, ResultMeta, StudyContentPayload, VerificationVerdict } from 'agent-protocol';
import { ConflictError, ForbiddenError, NotFoundError } from '../../../errors/app-error';
import { env } from '../../../lib/env';
import type { AgentTransport } from '../infrastructure/agent-ws.client';
import type { AuditRepository } from '../infrastructure/audit.repository';
import type { GenerationJobRepository } from '../infrastructure/generation-job.repository';
import type { UserTokenRepository } from '../infrastructure/user-token.repository';
import { verifyQuestionsPayload, verifyStudyContentPayload } from '../infrastructure/verifier';
import type {
  CreateGenerationJobDTO,
  GenerationJobListQueryDTO,
  UpdateAgentPolicyDTO,
} from './dto';
import type { AgentPolicy, AgentPolicySource } from './policy';
import type { AgentTokenService } from './token.service';
import {
  type Actor,
  type AgentBridgeStatus,
  type GenerationJobRecord,
  TERMINAL_JOB_STATUSES,
} from './types';

/** The only catalog surface the bridge is allowed to touch. */
export interface CatalogPort {
  importBulk(input: Record<string, unknown>): Promise<unknown>;
  createLinkContent(input: {
    chapterId: string;
    title: string;
    kind: 'link' | 'note';
    url?: string;
  }): Promise<unknown>;
}

export interface CreateJobResult {
  job: GenerationJobRecord;
  /** False when an idempotency key resolved to an existing job. */
  created: boolean;
}

/**
 * Main-side orchestration. Every accepted payload passes through the verifier
 * here — this service is the only place that writes generated content into the
 * database, and it never does so on unverified agent input.
 */
export class AgentBridgeAppService {
  constructor(
    private readonly deps: {
      jobs: GenerationJobRepository;
      tokens: UserTokenRepository;
      audit: AuditRepository;
      policy: AgentPolicySource;
      catalog: CatalogPort;
      transport: AgentTransport;
      maxPayloadChars?: number;
      triggerTokenTouch?: (tokenId: string, actor: Actor) => void;
    },
  ) {}

  // ── Jobs ──────────────────────────────────────────────────────────────────

  async createJob(input: CreateGenerationJobDTO, actor: Actor): Promise<CreateJobResult> {
    const policy = await this.deps.policy.get();

    if (input.idempotencyKey) {
      const existing = await this.deps.jobs.findByIdempotencyKey(
        actor.userId,
        input.idempotencyKey,
      );
      if (existing) return { job: existing, created: false };
    }

    const isAdmin = actor.role === 'admin';
    // Visibility is derived server-side; a student body can never request a
    // catalog write no matter what it sends.
    const visibility =
      isAdmin && (input.visibility ?? 'catalog') === 'catalog' ? 'catalog' : 'private';

    this.assertProviderAllowed(input.provider, isAdmin, policy);
    this.assertStructureWithinLimits(input, isAdmin, policy);

    const limits = {
      dailyJobQuota: isAdmin ? policy.adminDailyJobQuota : policy.studentDailyJobQuota,
      maxConcurrentJobs: isAdmin ? policy.adminMaxConcurrentJobs : policy.studentMaxConcurrentJobs,
    };

    const job = await this.deps.jobs.create(
      {
        jobId: crypto.randomUUID(),
        requestedByUserId: actor.userId,
        requesterRole: actor.role,
        tokenId: actor.tokenId ?? null,
        kind: input.kind,
        visibility,
        subject: input.subject,
        chapterId: input.chapterId ?? null,
        structure: input.structure ?? null,
        instruction: input.instruction,
        sourceText: input.sourceText ?? null,
        provider: input.provider ?? null,
        model: input.model ?? null,
        maxAttempts: input.maxAttempts,
        idempotencyKey: input.idempotencyKey ?? null,
      },
      limits,
    );

    await this.deps.audit.write({
      actorUserId: actor.userId,
      tokenId: actor.tokenId ?? null,
      action: 'job.created',
      jobId: job.jobId,
      ip: actor.ip ?? null,
      metadata: { kind: job.kind, visibility: job.visibility, subject: job.subject },
    });

    // Queued in Postgres first: a socket drop loses nothing because the
    // transport buffers and flushes on reconnect.
    this.deps.transport.assign(this.toJobSpec(job));
    return { job, created: true };
  }

  async listJobs(
    query: GenerationJobListQueryDTO,
    actor: Actor,
  ): Promise<{ rows: GenerationJobRecord[]; total: number }> {
    return this.deps.jobs.list({
      requesterId: actor.role === 'admin' ? undefined : actor.userId,
      status: query.status,
      limit: query.limit,
      offset: query.offset,
    });
  }

  async getJob(jobId: string, actor: Actor): Promise<GenerationJobRecord> {
    return this.requireJob(jobId, actor);
  }

  async cancelJob(jobId: string, actor: Actor): Promise<GenerationJobRecord> {
    const job = await this.requireJob(jobId, actor);
    if (TERMINAL_JOB_STATUSES.includes(job.status)) {
      throw new ConflictError(`Job is already ${job.status}.`);
    }
    const updated = await this.deps.jobs.update(jobId, {
      status: 'cancelled',
      completedAt: new Date().toISOString(),
      errorMessage: 'Cancelled by the requesting user.',
    });
    this.deps.transport.cancel(jobId);
    await this.audit(actor, 'job.cancelled', jobId);
    return updated ?? job;
  }

  // ── Agent callbacks ───────────────────────────────────────────────────────

  /**
   * Called by the transport after a chunked result was reassembled and its
   * SHA-256 matched. Returns the verdict sent back to the agent.
   */
  async handleAgentResult(meta: ResultMeta, payloadText: string): Promise<VerificationVerdict> {
    const policy = await this.deps.policy.get();
    const maxChars = Math.min(
      policy.maxPayloadChars,
      this.deps.maxPayloadChars ?? env.agentMaxPayloadChars,
    );

    if (payloadText.length > maxChars) {
      return this.reject(meta, [
        `Payload is ${payloadText.length} chars; the limit is ${maxChars}.`,
      ]);
    }

    const job = await this.deps.jobs.findById(meta.jobId);
    if (!job) return this.reject(meta, ['Unknown job id.']);
    if (TERMINAL_JOB_STATUSES.includes(job.status) || job.status === 'cancelled') {
      return this.reject(meta, [`Job is ${job.status}; results are no longer accepted.`]);
    }
    if (meta.kind !== job.kind) {
      return this.reject(meta, [
        `Result kind "${meta.kind}" does not match job kind "${job.kind}".`,
      ]);
    }

    const isAdmin = job.requesterRole === 'admin';
    const maxQuestions = isAdmin
      ? policy.maxQuestionsPerJob
      : Math.min(policy.userMaxQuestionsPerJob, policy.maxQuestionsPerJob);

    const outcome =
      job.kind === 'questions'
        ? verifyQuestionsPayload(payloadText, {
            structure: (job.structure ?? undefined) as JobSpec['structure'],
            minQuestions: policy.minQuestionsPerJob,
            maxQuestions,
          })
        : verifyStudyContentPayload(payloadText);

    await this.deps.jobs.update(job.jobId, {
      payloadSha256: meta.payloadSha256,
      questionCount: outcome.questionCount,
      verificationIssues: outcome.issues,
      attempts: meta.attempt,
      agentId: meta.agentId,
    });

    if (!outcome.accepted) {
      // Back to queued so the agent's retry (with these issues as feedback)
      // does not race a terminal state.
      await this.deps.jobs.update(job.jobId, { status: 'queued' });
      await this.deps.audit.write({
        actorUserId: null,
        tokenId: job.tokenId,
        action: 'job.verification_rejected',
        jobId: job.jobId,
        ip: null,
        metadata: { attempt: meta.attempt, issues: outcome.issues.slice(0, 25) },
      });
      return {
        jobId: job.jobId,
        attempt: meta.attempt,
        status: 'rejected',
        issues: outcome.issues.slice(0, 50),
      };
    }

    // Verified from here on: only now may anything be written to the database.
    if (job.visibility === 'private' || !isAdmin) {
      const needsApproval = policy.userJobsRequireApproval;
      const updated = await this.deps.jobs.update(job.jobId, {
        status: needsApproval ? 'pending_review' : 'completed',
        resultPayload: outcome.payload ?? null,
        verificationIssues: [],
        completedAt: needsApproval ? null : new Date().toISOString(),
      });
      await this.deps.audit.write({
        actorUserId: job.requestedByUserId,
        tokenId: job.tokenId,
        action: needsApproval ? 'job.pending_review' : 'job.draft_saved',
        jobId: job.jobId,
        ip: null,
        metadata: { attempt: meta.attempt, questionCount: outcome.questionCount },
      });
      return {
        jobId: job.jobId,
        attempt: meta.attempt,
        status: 'accepted',
        issues: [],
        importResult: { draft: true, status: updated?.status ?? 'pending_review' },
      };
    }

    return this.importVerifiedJob(job, outcome.payload, meta.attempt);
  }

  async handleAgentFailure(jobId: string, message: string): Promise<void> {
    const job = await this.deps.jobs.findById(jobId);
    if (!job || TERMINAL_JOB_STATUSES.includes(job.status) || job.status === 'cancelled') return;
    await this.deps.jobs.update(jobId, {
      status: 'failed',
      errorMessage: message.slice(0, 2000),
      completedAt: new Date().toISOString(),
    });
    await this.deps.audit.write({
      actorUserId: null,
      tokenId: job.tokenId,
      action: 'job.failed',
      jobId,
      ip: null,
      metadata: { message: message.slice(0, 500) },
    });
  }

  // ── Review (admin) ────────────────────────────────────────────────────────

  async approveJob(jobId: string, actor: Actor): Promise<GenerationJobRecord> {
    const job = await this.requireJob(jobId, actor);
    if (job.status !== 'pending_review' || job.resultPayload === null) {
      throw new ConflictError(`Job is ${job.status}; only pending_review jobs can be approved.`);
    }

    // Re-verify the stored payload: approval must not become a bypass even if
    // the row was tampered with outside this module.
    const outcome =
      job.kind === 'questions'
        ? verifyQuestionsPayload(JSON.stringify(job.resultPayload), {
            structure: (job.structure ?? undefined) as JobSpec['structure'],
            minQuestions: 0,
            maxQuestions: Number.MAX_SAFE_INTEGER,
          })
        : verifyStudyContentPayload(JSON.stringify(job.resultPayload));

    if (!outcome.accepted) {
      await this.deps.jobs.update(job.jobId, {
        status: 'failed',
        verificationIssues: outcome.issues,
        errorMessage: 'Stored payload failed re-verification at approval time.',
      });
      throw new ConflictError('The stored payload failed re-verification and was discarded.');
    }

    await this.deps.jobs.update(job.jobId, {
      approvedByUserId: actor.userId,
      approvedAt: new Date().toISOString(),
    });
    const verdict = await this.importVerifiedJob(job, outcome.payload, job.attempts || 1);
    await this.audit(actor, 'job.approved', job.jobId);
    return (await this.deps.jobs.findById(job.jobId)) ?? job ?? (verdict as never);
  }

  async rejectJob(jobId: string, actor: Actor, reason?: string): Promise<GenerationJobRecord> {
    const job = await this.requireJob(jobId, actor);
    if (job.status !== 'pending_review') {
      throw new ConflictError(`Job is ${job.status}; only pending_review jobs can be rejected.`);
    }
    const updated = await this.deps.jobs.update(jobId, {
      status: 'rejected',
      resultPayload: null,
      verificationIssues: reason ? [reason] : [],
      completedAt: new Date().toISOString(),
      errorMessage: reason ?? 'Rejected by an administrator.',
      approvedByUserId: actor.userId,
      approvedAt: new Date().toISOString(),
    });
    await this.audit(actor, 'job.rejected', jobId, { reason: reason ?? null });
    return updated ?? job;
  }

  // ── Ops ───────────────────────────────────────────────────────────────────

  async status(): Promise<AgentBridgeStatus> {
    const transport = this.deps.transport.status();
    return { ...transport, activeJobs: await this.deps.jobs.countActive() };
  }

  async getPolicy(): Promise<AgentPolicy> {
    return this.deps.policy.get();
  }

  async updatePolicy(input: UpdateAgentPolicyDTO, actor: Actor): Promise<AgentPolicy> {
    if (actor.role !== 'admin') {
      throw new ForbiddenError('Only administrators can change the agent policy.');
    }
    const policy = await this.deps.policy.update(input, actor.userId);
    await this.audit(actor, 'policy.updated', null, { changes: input });
    return policy;
  }

  /** Periodic sweep so a dead agent job cannot sit in `running` forever. */
  async sweep(): Promise<number> {
    return this.deps.jobs.expireStale(env.agentJobTimeoutMs);
  }

  // ── Internals ─────────────────────────────────────────────────────────────

  private async importVerifiedJob(
    job: GenerationJobRecord,
    payload: unknown,
    attempt: number,
  ): Promise<VerificationVerdict> {
    await this.deps.jobs.update(job.jobId, { status: 'importing' });
    try {
      let importResult: unknown;
      if (job.kind === 'questions') {
        importResult = await this.deps.catalog.importBulk(payload as Record<string, unknown>);
      } else {
        importResult = await this.importStudyContent(job, payload as StudyContentPayload);
      }

      await this.deps.jobs.update(job.jobId, {
        status: 'completed',
        importResult,
        resultPayload: null,
        completedAt: new Date().toISOString(),
      });
      if (job.kind === 'questions' && job.questionCount && job.questionCount > 0) {
        await this.deps.jobs.addQuestionsGenerated(job.requestedByUserId, job.questionCount);
      }
      await this.deps.audit.write({
        actorUserId: job.approvedByUserId ?? job.requestedByUserId,
        tokenId: job.tokenId,
        action: 'job.imported',
        jobId: job.jobId,
        ip: null,
        metadata: { kind: job.kind, attempt, questionCount: job.questionCount },
      });
      return {
        jobId: job.jobId,
        attempt,
        status: 'accepted',
        issues: [],
        importResult: { imported: true, result: importResult },
      };
    } catch (error) {
      // The payload itself was valid, so this is not a generation failure.
      // Mark it distinctly and report it to an admin instead of retrying.
      const message = error instanceof Error ? error.message : String(error);
      await this.deps.jobs.update(job.jobId, {
        status: 'import_failed',
        errorMessage: message.slice(0, 2000),
      });
      await this.deps.audit.write({
        actorUserId: job.approvedByUserId ?? job.requestedByUserId,
        tokenId: job.tokenId,
        action: 'job.import_failed',
        jobId: job.jobId,
        ip: null,
        metadata: { message: message.slice(0, 500) },
      });
      return { jobId: job.jobId, attempt, status: 'accepted', issues: [] };
    }
  }

  private async importStudyContent(
    job: GenerationJobRecord,
    payload: StudyContentPayload,
  ): Promise<{ imported: number }> {
    if (!job.chapterId) {
      throw new ConflictError('Study-content jobs need a target chapter before import.');
    }
    for (const item of payload.items) {
      await this.deps.catalog.createLinkContent({
        chapterId: job.chapterId,
        title: item.title,
        kind: item.kind,
        url: item.kind === 'note' ? item.body : item.url,
      });
    }
    return { imported: payload.items.length };
  }

  private reject(meta: ResultMeta, issues: string[]): VerificationVerdict {
    return {
      jobId: meta.jobId,
      attempt: meta.attempt,
      status: 'rejected',
      issues: issues.slice(0, 50),
    };
  }

  private async requireJob(jobId: string, actor: Actor): Promise<GenerationJobRecord> {
    const job = await this.deps.jobs.findById(jobId);
    if (!job) throw new NotFoundError('Generation job not found.');
    if (job.requestedByUserId !== actor.userId && actor.role !== 'admin') {
      throw new ForbiddenError('You can only access your own generation jobs.');
    }
    return job;
  }

  private async audit(
    actor: Actor,
    action: string,
    jobId: string | null,
    metadata: Record<string, unknown> = {},
  ): Promise<void> {
    await this.deps.audit.write({
      actorUserId: actor.userId,
      tokenId: actor.tokenId ?? null,
      action,
      jobId,
      ip: actor.ip ?? null,
      metadata,
    });
  }

  private assertProviderAllowed(
    provider: string | undefined,
    isAdmin: boolean,
    policy: AgentPolicy,
  ): void {
    if (!provider) return;
    const allowed = isAdmin
      ? policy.allowedProviders
      : policy.studentProviders.length > 0
        ? policy.studentProviders
        : policy.allowedProviders;
    if (allowed.length > 0 && !allowed.includes(provider)) {
      throw new ForbiddenError(`Provider "${provider}" is not allowed for this account.`);
    }
  }

  private assertStructureWithinLimits(
    input: CreateGenerationJobDTO,
    isAdmin: boolean,
    policy: AgentPolicy,
  ): void {
    if (input.kind !== 'questions' || !input.structure) return;
    const target = input.structure.chapters.reduce(
      (sum, chapter) => sum + chapter.topics.reduce((inner, topic) => inner + topic.target, 0),
      0,
    );
    const max = isAdmin
      ? policy.maxQuestionsPerJob
      : Math.min(policy.userMaxQuestionsPerJob, policy.maxQuestionsPerJob);
    if (target > max) {
      throw new ConflictError(
        `Structure asks for ${target} question(s); this account is limited to ${max}.`,
      );
    }
  }

  private toJobSpec(job: GenerationJobRecord): JobSpec {
    return {
      jobId: job.jobId,
      kind: job.kind,
      subject: job.subject,
      prompt: job.instruction,
      sourceText: job.sourceText ?? undefined,
      structure: (job.structure ?? undefined) as JobSpec['structure'],
      chapterId: job.chapterId ?? undefined,
      provider: job.provider ?? undefined,
      model: job.model ?? undefined,
      maxAttempts: job.maxAttempts,
      idempotencyKey: job.idempotencyKey ?? undefined,
    };
  }
}

export type AgentBridgeModuleServices = {
  appService: AgentBridgeAppService;
  tokenService: AgentTokenService;
  repository: { jobs: GenerationJobRepository; tokens: UserTokenRepository };
};
