import { queryOne } from '../../../lib/db';
import {
  type AgentPolicy,
  AgentPolicySchema,
  type AgentPolicySource,
  defaultAgentPolicy,
} from '../application/policy';

/**
 * `public.agent_policies` holds one JSON document. Reads are served from memory
 * and refreshed on the same cadence as the existing security settings, so the
 * hot path never waits on the database for limits.
 */
let cached: AgentPolicy | null = null;

export function getCachedAgentPolicy(): AgentPolicy {
  return cached ?? defaultAgentPolicy();
}

export function setCachedAgentPolicy(policy: AgentPolicy): void {
  cached = policy;
}

export class AgentPolicyRepository implements AgentPolicySource {
  async get(): Promise<AgentPolicy> {
    try {
      const row = await queryOne<{ config: Partial<AgentPolicy> }>(
        `select config from public.agent_policies where id = 'default'`,
        [],
        'Could not load the agent policy.',
      );
      // Merge over defaults so a document written by an older release gains new
      // fields instead of failing validation.
      const parsed = AgentPolicySchema.parse({ ...defaultAgentPolicy(), ...(row?.config ?? {}) });
      setCachedAgentPolicy(parsed);
      return parsed;
    } catch (error) {
      // Keep serving the last-known policy; a missing table (migration pending)
      // must not take the whole agent layer down.
      console.warn(
        `[agent-bridge] could not load policy, using cached defaults: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return getCachedAgentPolicy();
    }
  }

  async update(input: Partial<AgentPolicy>, updatedByUserId: string): Promise<AgentPolicy> {
    const merged = AgentPolicySchema.parse({ ...(await this.get()), ...input });
    await queryOne(
      `insert into public.agent_policies (id, config, updated_by_user_id, updated_at)
       values ('default', $1, $2, now())
       on conflict (id) do update
         set config = excluded.config,
             updated_by_user_id = excluded.updated_by_user_id,
             updated_at = now()
       returning id`,
      [JSON.stringify(merged), updatedByUserId],
      'Could not save the agent policy.',
    );
    setCachedAgentPolicy(merged);
    return merged;
  }
}
