import { BadRequestError } from 'app-domain';
import type { Id } from 'app-shared';
import { isBootstrapAdmin } from '../../../lib/env';
import type { BlocklistRepository } from '../infrastructure/blocklist.repository';

export class BlocklistAppService {
  private blocked = new Set<string>();
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(private readonly repository: BlocklistRepository) {}

  /**
   * Serialize DB-backed cache changes so concurrent same-process requests cannot
   * race on the in-memory snapshot. This is only a local ordering safeguard:
   * correctness across instances comes from the repository's targeted statements.
   */
  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.writeQueue.then(operation, operation);
    // A failed operation must not poison the queue for subsequent writes.
    this.writeQueue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  async refresh(): Promise<void> {
    await this.enqueue(async () => {
      const stored = await this.repository.read();
      this.blocked = new Set(stored.userIds);
    });
  }

  isBlocked(userId: Id): boolean {
    return this.blocked.has(userId);
  }

  list(): string[] {
    return [...this.blocked];
  }

  async set(
    actorId: Id,
    targetId: Id,
    blocked: boolean,
    reason?: string,
  ): Promise<{ userIds: Id[]; reason?: string }> {
    if (blocked && actorId === targetId) {
      throw new BadRequestError('You cannot block your own account.');
    }

    return this.enqueue<{ userIds: Id[]; reason?: string }>(async () => {
      await this.repository.setOne(targetId, blocked, reason, actorId);

      // Only mutate the cache after persistence succeeds, and only for the target.
      if (blocked) this.blocked.add(targetId);
      else this.blocked.delete(targetId);

      return { userIds: [...this.blocked], ...(reason ? { reason } : {}) };
    });
  }

  /** Bootstrap admins can never be locked out by a UI action. */
  assertBlockable(email: string): void {
    if (isBootstrapAdmin(email)) {
      throw new BadRequestError('This administrator account cannot be blocked.');
    }
  }
}
