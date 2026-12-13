import { execute } from '../../../lib/db';

export interface AuditEntry {
  actorUserId: string | null;
  tokenId: string | null;
  action: string;
  jobId: string | null;
  ip: string | null;
  metadata?: Record<string, unknown>;
}

/**
 * Append-only audit trail for token and job mutations. Writes are awaited by
 * the service so a mutation cannot be reported as successful without a row.
 * Auditing is intentionally not transactional with the job write: losing an
 * audit row is a failure we surface, not something to hide.
 */
export class AuditRepository {
  async write(entry: AuditEntry): Promise<void> {
    await execute(
      `insert into public.agent_audit_log
         (actor_user_id, token_id, action, job_id, ip, metadata)
       values ($1,$2,$3,$4,$5,$6)`,
      [
        entry.actorUserId,
        entry.tokenId,
        entry.action,
        entry.jobId,
        entry.ip,
        JSON.stringify(entry.metadata ?? {}),
      ],
      'Could not write the agent audit log entry.',
    );
  }

  async listForJob(
    jobId: string,
  ): Promise<{ action: string; createdAt: string; metadata: unknown }[]> {
    const { query } = await import('../../../lib/db');
    const rows = await query<{ action: string; created_at: Date | string; metadata: unknown }>(
      `select action, created_at, metadata from public.agent_audit_log
       where job_id = $1 order by created_at asc limit 200`,
      [jobId],
      'Could not load the agent audit log.',
    );
    return rows.map((row) => ({
      action: row.action,
      createdAt: new Date(row.created_at).toISOString(),
      metadata: row.metadata,
    }));
  }
}
