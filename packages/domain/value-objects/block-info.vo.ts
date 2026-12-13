import type { Id, reasonType } from 'app-shared';
import { ActionInfoVO } from './action-info.vo';

export class BlockInfoVO {
  private constructor(
    readonly action: ActionInfoVO,
    readonly blocked: boolean,
  ) {}

  static create(
    blockedBy: Id,
    reason?: reasonType | null,
    blockedAt: Date = new Date(),
  ): BlockInfoVO {
    return new BlockInfoVO(ActionInfoVO.create(blockedBy, reason, blockedAt), true);
  }

  static none(): BlockInfoVO {
    return new BlockInfoVO(ActionInfoVO.none(), false);
  }

  static rehydrate(
    blockedBy: Id | null,
    blocked: boolean,
    blockedAt: Date | null,
    reason: reasonType | null,
  ): BlockInfoVO {
    return new BlockInfoVO(ActionInfoVO.rehydrate(blockedBy, blockedAt, reason), blocked);
  }

  get isBlocked(): boolean {
    return this.blocked;
  }

  get blockedBy(): Id | null {
    return this.action.actorId;
  }

  get blockedAt(): Date | null {
    return this.action.occurredAt;
  }

  get reason(): reasonType | null {
    return this.action.reason;
  }

  block(actorId: Id, reason?: reasonType | null, at: Date = new Date()): BlockInfoVO {
    return BlockInfoVO.create(actorId, reason, at);
  }

  unblock(): BlockInfoVO {
    if (!this.blocked) return this;
    return BlockInfoVO.none();
  }
}
