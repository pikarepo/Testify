import type { Id, reasonType } from 'app-shared';
import { BadRequestError } from '../errors/app-error';
import { ActionInfoVO } from './action-info.vo';

export class DeleteInfoVO {
  private constructor(
    readonly action: ActionInfoVO,
    readonly deleted: boolean,
  ) {}

  static create(
    deletedBy: Id,
    reason?: reasonType | null,
    deletedAt: Date = new Date(),
  ): DeleteInfoVO {
    return new DeleteInfoVO(ActionInfoVO.create(deletedBy, reason, deletedAt), true);
  }

  static none(): DeleteInfoVO {
    return new DeleteInfoVO(ActionInfoVO.none(), false);
  }

  static rehydrate(
    deletedBy: Id | null,
    deleted: boolean,
    deletedAt: Date | null,
    reason: reasonType | null,
  ): DeleteInfoVO {
    return new DeleteInfoVO(ActionInfoVO.rehydrate(deletedBy, deletedAt, reason), deleted);
  }

  get isDeleted(): boolean {
    return this.deleted;
  }

  get deletedBy(): Id | null {
    return this.action.actorId;
  }

  get deletedAt(): Date | null {
    return this.action.occurredAt;
  }

  get reason(): reasonType | null {
    return this.action.reason;
  }

  /** Restores the row and forgets the delete record. */
  restore(): DeleteInfoVO {
    if (!this.deleted) return this;
    return DeleteInfoVO.none();
  }

  /** A second delete must not erase the first record. */
  assertNotDeleted(): void {
    if (this.deleted) {
      throw new BadRequestError('This record is already deleted.');
    }
  }
}
