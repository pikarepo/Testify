import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Id, reasonType } from 'app-shared';
import { type AgentJobQuery, agentService } from './agent.service';
import type {
  AgentJob,
  AgentPolicy,
  CreateAgentJobInput,
  CreateAgentTokenInput,
} from './agent.types';

export const AGENT_QUERY_KEY = ['admin', 'agent'] as const;

export function useAgentStatus() {
  return useQuery({
    queryKey: [...AGENT_QUERY_KEY, 'status'],
    queryFn: ({ signal }) => agentService.status({ signal }),
    staleTime: 5_000,
    // The agent connection is operational state; keep it fresh while open.
    refetchInterval: 15_000,
  });
}

export function useAgentJobs(query: AgentJobQuery = {}) {
  return useQuery({
    queryKey: [...AGENT_QUERY_KEY, 'jobs', query],
    queryFn: ({ signal }) => agentService.jobs(query, { signal }),
    staleTime: 2_000,
    refetchInterval: 5_000,
  });
}

export function useAgentJob(jobId: Id | null) {
  return useQuery({
    queryKey: [...AGENT_QUERY_KEY, 'job', jobId],
    queryFn: ({ signal }) => agentService.job(jobId as string, { signal }),
    enabled: Boolean(jobId),
    staleTime: 1_000,
    refetchInterval: 3_000,
  });
}

export function useAgentPolicy() {
  return useQuery({
    queryKey: [...AGENT_QUERY_KEY, 'policy'],
    queryFn: ({ signal }) => agentService.policy({ signal }),
    staleTime: 30_000,
  });
}

export function useAgentTokens() {
  return useQuery({
    queryKey: [...AGENT_QUERY_KEY, 'tokens'],
    queryFn: ({ signal }) => agentService.tokens(undefined, { signal }),
    staleTime: 10_000,
  });
}

function useInvalidateJobs() {
  const client = useQueryClient();
  return (job?: AgentJob) => {
    void client.invalidateQueries({ queryKey: [...AGENT_QUERY_KEY, 'jobs'] });
    if (job) void client.invalidateQueries({ queryKey: [...AGENT_QUERY_KEY, 'job', job.jobId] });
    void client.invalidateQueries({ queryKey: [...AGENT_QUERY_KEY, 'status'] });
  };
}

export function useCreateAgentJob() {
  const invalidate = useInvalidateJobs();
  return useMutation({
    mutationFn: (input: CreateAgentJobInput) => agentService.createJob(input),
    onSuccess: (job) => invalidate(job),
  });
}

export function useCancelAgentJob() {
  const invalidate = useInvalidateJobs();
  return useMutation({
    mutationFn: (jobId: Id) => agentService.cancelJob(jobId),
    onSuccess: (job) => invalidate(job),
  });
}

export function useApproveAgentJob() {
  const invalidate = useInvalidateJobs();
  return useMutation({
    mutationFn: (jobId: Id) => agentService.approveJob(jobId),
    onSuccess: (job) => invalidate(job),
  });
}

export function useRejectAgentJob() {
  const invalidate = useInvalidateJobs();
  return useMutation({
    mutationFn: ({ jobId, reason }: { jobId: Id; reason?: reasonType }) =>
      agentService.rejectJob(jobId, reason),
    onSuccess: (job) => invalidate(job),
  });
}

export function useCreateAgentToken() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateAgentTokenInput) => agentService.createToken(input),
    onSuccess: () => void client.invalidateQueries({ queryKey: [...AGENT_QUERY_KEY, 'tokens'] }),
  });
}

export function useRevokeAgentToken() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: Id) => agentService.revokeToken(id),
    onSuccess: () => void client.invalidateQueries({ queryKey: [...AGENT_QUERY_KEY, 'tokens'] }),
  });
}

export function useRotateAgentToken() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: Id) => agentService.rotateToken(id),
    onSuccess: () => void client.invalidateQueries({ queryKey: [...AGENT_QUERY_KEY, 'tokens'] }),
  });
}

export function useUpdateAgentPolicy() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<AgentPolicy>) => agentService.updatePolicy(patch),
    onSuccess: () => void client.invalidateQueries({ queryKey: [...AGENT_QUERY_KEY, 'policy'] }),
  });
}
