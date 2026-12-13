import type { Context } from 'hono';
import { z } from 'zod';
import { BaseController } from '../../../core/controller/base.controller';
import { clientIp } from '../../rate-limit/presentation/rate-limit.middleware';
import type { AgentBridgeAppService } from '../application/agent-bridge.app.service';
import {
  type CreateAgentTokenDTO,
  CreateAgentTokenDTOSchema,
  CreateGenerationJobDTOSchema,
  type GenerationJobListQueryDTO,
  GenerationJobListQuerySchema,
  ReviewGenerationJobDTOSchema,
  RotateAgentTokenDTOSchema,
  UpdateAgentPolicyDTOSchema,
} from '../application/dto';
import type { AgentTokenService } from '../application/token.service';
import type { Actor } from '../application/types';

function actorOf(c: Context): Actor {
  const profile = c.get('profile');
  const token = c.get('agentToken');
  return {
    userId: profile.id,
    role: profile.role === 'admin' ? 'admin' : 'student',
    tokenId: token?.id ?? null,
    ip: clientIp(c),
  };
}

export class AgentBridgeController extends BaseController<AgentBridgeAppService> {
  constructor(
    service: AgentBridgeAppService,
    private readonly tokens: AgentTokenService,
  ) {
    super(service);
  }

  // ── Tokens ────────────────────────────────────────────────────────────────

  createToken = async (c: Context) => {
    const dto = await this.body<CreateAgentTokenDTO>(c, CreateAgentTokenDTOSchema);
    const issued = await this.tokens.create(dto, actorOf(c));
    this.noCache(c);
    // Plaintext is returned exactly once; only the hash is stored.
    return this.created(c, { token: issued.token, ...issued.record });
  };

  listTokens = async (c: Context) => {
    this.noCache(c);
    return this.ok(c, await this.tokens.list(actorOf(c), c.req.query('userId')));
  };

  revokeToken = async (c: Context) => {
    await this.tokens.revoke(this.param(c, 'id', z.uuid()), actorOf(c));
    return this.noContent(c);
  };

  rotateToken = async (c: Context) => {
    const dto = RotateAgentTokenDTOSchema.parse(await c.req.json().catch(() => ({})));
    const issued = await this.tokens.rotate(
      this.param(c, 'id', z.uuid()),
      actorOf(c),
      dto.expiresInDays,
    );
    this.noCache(c);
    return this.created(c, { token: issued.token, ...issued.record });
  };

  // ── Jobs ──────────────────────────────────────────────────────────────────

  createJob = async (c: Context) => {
    const dto = await this.body(c, CreateGenerationJobDTOSchema);
    const result = await this.service.createJob(dto, actorOf(c));
    return result.created ? this.accepted(c, result.job) : this.ok(c, result.job);
  };

  listJobs = async (c: Context) => {
    const query = this.query<GenerationJobListQueryDTO>(c, GenerationJobListQuerySchema);
    const { rows, total } = await this.service.listJobs(query, actorOf(c));
    return this.paginated(c, rows, {
      page: Math.floor(query.offset / query.limit) + 1,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
      hasNextPage: query.offset + query.limit < total,
      hasPrevPage: query.offset > 0,
    });
  };

  getJob = async (c: Context) => {
    this.noCache(c);
    return this.ok(c, await this.service.getJob(this.param(c, 'jobId', z.uuid()), actorOf(c)));
  };

  cancelJob = async (c: Context) => {
    return this.ok(c, await this.service.cancelJob(this.param(c, 'jobId', z.uuid()), actorOf(c)));
  };

  approveJob = async (c: Context) => {
    return this.ok(c, await this.service.approveJob(this.param(c, 'jobId', z.uuid()), actorOf(c)));
  };

  rejectJob = async (c: Context) => {
    const dto = ReviewGenerationJobDTOSchema.parse(await c.req.json().catch(() => ({})));
    return this.ok(
      c,
      await this.service.rejectJob(this.param(c, 'jobId', z.uuid()), actorOf(c), dto.reason),
    );
  };

  // ── Ops ───────────────────────────────────────────────────────────────────

  status = async (c: Context) => {
    this.noCache(c);
    return this.ok(c, await this.service.status());
  };

  getPolicy = async (c: Context) => {
    this.noCache(c);
    return this.ok(c, await this.service.getPolicy());
  };

  updatePolicy = async (c: Context) => {
    const dto = await this.body(c, UpdateAgentPolicyDTOSchema);
    return this.ok(c, await this.service.updatePolicy(dto, actorOf(c)));
  };
}
