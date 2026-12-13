import type { Id, reasonType } from 'app-shared';
import { ROLES, roleSchema } from 'app-shared';
import { BadRequestError } from '../../../errors/app-error';
import type { EffectiveDate } from '../../../value-objects/effective-date.vo';
import { EnumVO } from '../../../value-objects/enum.vo';

export type ProfileRole = (typeof ROLES)[number];

export class RoleVO extends EnumVO<ProfileRole> {
  constructor(value: string) {
    super(value, ROLES);
  }

  static create(value: string): RoleVO {
    if (!roleSchema.safeParse(value).success) {
      throw new BadRequestError(`Invalid role '${value}'. Allowed roles: ${ROLES.join(', ')}`);
    }
    return new RoleVO(value);
  }

  static rehydrate(value: string): RoleVO {
    return new RoleVO(value);
  }
}

export class RoleInfoVO {
  private constructor(
    readonly role: RoleVO,
    readonly from: EffectiveDate | null,
    readonly performedBy: Id | null,
    readonly reason: reasonType | null,
  ) {}

  static none(): RoleInfoVO {
    return new RoleInfoVO(RoleVO.create('student'), null, null, null);
  }

  static system(role: RoleVO): RoleInfoVO {
    return new RoleInfoVO(role, null, null, null);
  }

  static assigned(
    role: RoleVO,
    from: EffectiveDate,
    actor: Id,
    reason?: reasonType | null,
  ): RoleInfoVO {
    return new RoleInfoVO(role, from, actor, reason ?? null);
  }

  static rehydrate(
    role: RoleVO,
    from: EffectiveDate | null,
    assignedBy: Id | null,
    reason: reasonType | null,
  ): RoleInfoVO {
    return new RoleInfoVO(role, from, assignedBy, reason);
  }

  equals(role: RoleVO): boolean {
    return this.role.value === role.value;
  }

  get isAdmin(): boolean {
    return this.role.value === 'admin';
  }
}
