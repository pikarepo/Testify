import type { Id, reasonType } from 'app-shared';
import { type HttpRequestOptions, http, type PaginatedResponse } from '../../lib';
import type {
  AgentJob,
  AgentJobStatus,
  AgentPolicy,
  AgentStatus,
  AgentToken,
  CreateAgentJobInput,
  CreateAgentTokenInput,
  IssuedAgentToken,
} from './agent.types';

export interface AgentJobQuery {
  status?: AgentJobStatus;
  limit?: number;
  offset?: number;
}

export class AgentService {
  status(options?: HttpRequestOptions): Promise<AgentStatus> {
    return http.get<AgentStatus>('/agent-bridge/status', options);
  }

  jobs(
    query: AgentJobQuery = {},
    options?: HttpRequestOptions,
  ): Promise<PaginatedResponse<AgentJob>> {
    const params = new URLSearchParams();
    if (query.status) params.set('status', query.status);
    if (query.limit) params.set('limit', String(query.limit));
    if (query.offset) params.set('offset', String(query.offset));
    const serialized = params.toString();
    const suffix = serialized ? `?${serialized}` : '';
    return http.get<PaginatedResponse<AgentJob>>(`/agent-bridge/generate${suffix}`, options);
  }

  job(jobId: Id, options?: HttpRequestOptions): Promise<AgentJob> {
    return http.get<AgentJob>(`/agent-bridge/generate/${jobId}`, options);
  }

  createJob(input: CreateAgentJobInput): Promise<AgentJob> {
    return http.post<AgentJob>('/agent-bridge/generate', input);
  }

  cancelJob(jobId: Id): Promise<AgentJob> {
    return http.post<AgentJob>(`/agent-bridge/generate/${jobId}/cancel`);
  }

  approveJob(jobId: Id): Promise<AgentJob> {
    return http.post<AgentJob>(`/agent-bridge/generate/${jobId}/approve`);
  }

  rejectJob(jobId: Id, reason?: reasonType): Promise<AgentJob> {
    return http.post<AgentJob>(`/agent-bridge/generate/${jobId}/reject`, { reason });
  }

  policy(options?: HttpRequestOptions): Promise<AgentPolicy> {
    return http.get<AgentPolicy>('/agent-bridge/policies', options);
  }

  updatePolicy(patch: Partial<AgentPolicy>): Promise<AgentPolicy> {
    return http.patch<AgentPolicy>('/agent-bridge/policies', patch);
  }

  tokens(userId?: Id, options?: HttpRequestOptions): Promise<AgentToken[]> {
    const suffix = userId ? `?userId=${encodeURIComponent(userId)}` : '';
    return http.get<AgentToken[]>(`/agent-bridge/tokens${suffix}`, options);
  }

  createToken(input: CreateAgentTokenInput): Promise<IssuedAgentToken> {
    return http.post<IssuedAgentToken>('/agent-bridge/tokens', input);
  }

  revokeToken(id: Id): Promise<null> {
    return http.post<null>(`/agent-bridge/tokens/${id}/revoke`);
  }

  rotateToken(id: Id, expiresInDays?: number | null): Promise<IssuedAgentToken> {
    return http.post<IssuedAgentToken>(`/agent-bridge/tokens/${id}/rotate`, { expiresInDays });
  }
}

export const agentService = new AgentService();
