import { z } from 'zod';

/**
 * DB-backed agent policy. Values are cached in memory and refreshed with the
 * same cadence as the existing security settings, so admins can change limits
 * without a restart while requests keep a cheap read path.
 */
export const AgentPolicySchema = z.object({
  /** Student jobs are drafts until an admin approves them. */
  userJobsRequireApproval: z.boolean().default(true),
  minQuestionsPerJob: z.coerce.number().int().min(0).max(10_000).default(1),
  maxQuestionsPerJob: z.coerce.number().int().min(1).max(10_000).default(2_000),
  userMaxQuestionsPerJob: z.coerce.number().int().min(1).max(10_000).default(100),
  studentDailyJobQuota: z.coerce.number().int().min(0).max(1_000).default(20),
  adminDailyJobQuota: z.coerce.number().int().min(0).max(10_000).default(500),
  studentMaxConcurrentJobs: z.coerce.number().int().min(1).max(50).default(1),
  adminMaxConcurrentJobs: z.coerce.number().int().min(1).max(500).default(10),
  /** Empty list means "any provider the agent server has configured". */
  allowedProviders: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  /** Extra restriction for student tokens; empty means the same as allowed. */
  studentProviders: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  /** Hard cap on a payload accepted for verification/import. */
  maxPayloadChars: z.coerce.number().int().min(1_000).max(50_000_000).default(8_000_000),
});

export type AgentPolicy = z.infer<typeof AgentPolicySchema>;

export function defaultAgentPolicy(): AgentPolicy {
  return AgentPolicySchema.parse({});
}

export interface AgentPolicySource {
  get(): Promise<AgentPolicy>;
  update(input: Partial<AgentPolicy>, updatedByUserId: string): Promise<AgentPolicy>;
}
