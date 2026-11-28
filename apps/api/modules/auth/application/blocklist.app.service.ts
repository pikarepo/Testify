import { BadRequestError } from 'app-domain';
import { isBootstrapAdmin } from '../../../lib/env';
import { BlocklistRepository } from '../infrastructure/blocklist.repository';

export class BlocklistAppService {
  private blocked = new Set<string>();

  constructor(private readonly repository: BlocklistRepository) {}

  async refresh(): Promise<void> {
    const stored = await this.repository.read();
    this.blocked = new Set(stored.userIds);
  }

  isBlocked(userId: string): boolean {
    return this.blocked.has(userId);
  }

  list(): string[] {
    return [...this.blocked];
  }

  async set(
    actorId: string,
    targetId: string,
    blocked: boolean,
    reason?: string,
  ): Promise<{ userIds: string[]; reason?: string }> {
    if (actorId === targetId) {
      throw new BadRequestError('You cannot block your own account.');
    }

    const next = new Set(this.blocked);
    if (blocked) next.add(targetId);
    else next.delete(targetId);

    const value = { userIds: [...next], reason: reason ?? null };
    await this.repository.write({ userIds: value.userIds }, actorId);
    this.blocked = next;
    return { userIds: [...next], ...(reason ? { reason } : {}) };
  }

  /** Bootstrap admins can never be locked out by a UI action. */
  assertBlockable(email: string): void {
    if (isBootstrapAdmin(email)) {
      throw new BadRequestError('This administrator account cannot be blocked.');
    }
  }
}
