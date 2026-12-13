import type { dateTimeType, emailType, Id, nameType, Role, reasonType } from 'app-shared';
import { idSchema, positiveQuantitySchema, roleSchema } from 'app-shared';
import { AggregateRoot } from '../../aggregate-root';
import { BadRequestError } from '../../errors/app-error';
import { BanInfoVO } from '../../value-objects/ban-info.vo';
import { BlockInfoVO } from '../../value-objects/block-info.vo';
import { DeleteInfoVO } from '../../value-objects/delete-info.vo';
import { EffectiveDate } from '../../value-objects/effective-date.vo';
import { EmailVO } from '../../value-objects/email.vo';
import { ExpirationDate } from '../../value-objects/expiration-date.vo';
import { Quantity } from '../../value-objects/quantity.vo';
import { ProfileBanExtendedEvent } from './events/profile-ban-extended.event';
import { ProfileBanLiftedEvent } from './events/profile-ban-lifted.event';
import { ProfileBanShortenedEvent } from './events/profile-ban-shortened.event';
import { ProfileBannedEvent } from './events/profile-banned.event';
import { ProfileBlockLiftedEvent } from './events/profile-block-lifted.event';
import { ProfileBlockedEvent } from './events/profile-blocked.event';
import { ProfileClassroomAssignedEvent } from './events/profile-classroom-assigned.event';
import { ProfileDeleteLiftedEvent } from './events/profile-delete-lifted.event';
import { ProfileDeletedEvent } from './events/profile-deleted.event';
import { ProfileLoggedInEvent } from './events/profile-logged-in.event';
import { ProfileRoleAssignedEvent } from './events/profile-role-assigned.event';
import { ProfileSignedInEvent } from './events/profile-signed-in.event';
import type { ProfileReadModel } from './read-models/profile.read-model';
import { NameInfoVO } from './value-objects/name-info.vo';
import { RoleInfoVO, RoleVO } from './value-objects/role-info.vo';

type CreateProfileProps = {
  classId?: Id | null;
  email: emailType;
  fullName: nameType;
  id: Id;
  role?: Role;
  semesterId?: Id | null;
};

function iso(value: Date): dateTimeType {
  return value.toISOString() as dateTimeType;
}

function requireDays(days: number): number {
  if (!positiveQuantitySchema.safeParse(days).success) {
    throw new BadRequestError('Days must be a positive whole number.');
  }
  return days;
}

function requireId(value: Id, label: string): Id {
  if (!idSchema.safeParse(value).success) {
    throw new BadRequestError(`${label} must be a valid id.`);
  }
  return value;
}

export class ProfileAggregate extends AggregateRoot {
  private constructor(
    private _ban: BanInfoVO,
    private _block: BlockInfoVO,
    private _classId: Id | null,
    private _createdAt: EffectiveDate,
    private _delete: DeleteInfoVO,
    private _email: EmailVO,
    private readonly _id: Id,
    private _lastLogin: EffectiveDate | null,
    private _name: NameInfoVO,
    private _role: RoleInfoVO,
    private _semesterId: Id | null,
    private _version: Quantity,
  ) {
    super();
  }

  get ban(): BanInfoVO {
    return this._ban;
  }

  get block(): BlockInfoVO {
    return this._block;
  }

  get classId(): Id | null {
    return this._classId;
  }

  get createdAt(): EffectiveDate {
    return this._createdAt;
  }

  get deleted(): DeleteInfoVO {
    return this._delete;
  }

  get email(): EmailVO {
    return this._email;
  }

  get id(): Id {
    return this._id;
  }

  get lastLogin(): EffectiveDate | null {
    return this._lastLogin;
  }

  get name(): NameInfoVO {
    return this._name;
  }

  get role(): RoleInfoVO {
    return this._role;
  }

  get semesterId(): Id | null {
    return this._semesterId;
  }

  get version(): Quantity {
    return this._version;
  }

  static create(props: CreateProfileProps): ProfileAggregate {
    const id = requireId(props.id, 'Profile id');
    const role =
      props.role === undefined ? RoleInfoVO.none() : RoleInfoVO.system(RoleVO.create(props.role));

    return new ProfileAggregate(
      BanInfoVO.none(),
      BlockInfoVO.none(),
      props.classId ? requireId(props.classId, 'Class id') : null,
      EffectiveDate.today(),
      DeleteInfoVO.none(),
      EmailVO.create(props.email),
      id,
      null,
      NameInfoVO.create(props.fullName),
      role,
      props.semesterId ? requireId(props.semesterId, 'Semester id') : null,
      Quantity.zero(),
    );
  }

  static rehydrate(
    ban: BanInfoVO,
    block: BlockInfoVO,
    classId: Id | null,
    createdAt: EffectiveDate,
    deleted: DeleteInfoVO,
    email: EmailVO,
    id: Id,
    lastLogin: EffectiveDate | null,
    name: NameInfoVO,
    role: RoleInfoVO,
    semesterId: Id | null,
    version: Quantity,
  ): ProfileAggregate {
    return new ProfileAggregate(
      ban,
      block,
      classId,
      createdAt,
      deleted,
      email,
      id,
      lastLogin,
      name,
      role,
      semesterId,
      version,
    );
  }

  assignClassroom(classId: Id, semesterId: Id): void {
    if (this._classId !== null || this._semesterId !== null) {
      throw new BadRequestError('This profile already belongs to a classroom.');
    }
    this._classId = requireId(classId, 'Class id');
    this._semesterId = requireId(semesterId, 'Semester id');
    this.raise(
      new ProfileClassroomAssignedEvent({
        profileId: this._id,
        classId: this._classId,
        semesterId: this._semesterId,
        assignedAt: iso(new Date()),
      }),
    );
  }

  assignRole(role: Role, actor: Id, reason?: reasonType | null): void {
    if (!roleSchema.safeParse(role).success) {
      throw new BadRequestError(`Invalid role '${role}'.`);
    }
    const next = RoleVO.create(role);
    if (this._role.equals(next)) {
      throw new BadRequestError('Profile already has this role.');
    }
    const assignedBy = requireId(actor, 'Actor id');
    this._role = RoleInfoVO.assigned(next, EffectiveDate.today(), assignedBy, reason);
    this.raise(
      new ProfileRoleAssignedEvent({
        profileId: this._id,
        role: next.value,
        assignedBy,
        reason: reason ?? null,
        assignedAt: iso(new Date()),
      }),
    );
  }

  banUser(actor: Id, days: number, reason?: reasonType | null): void {
    if (this._ban.isBan) {
      throw new BadRequestError(
        `This profile is already banned for ${this._ban.remainingDays} days.`,
      );
    }
    if (this._id === actor) throw new BadRequestError('You cannot ban yourself.');
    if (this._role.isAdmin) throw new BadRequestError('Administrators cannot be banned.');

    const until = ExpirationDate.fromDays(requireDays(days));
    const bannedBy = requireId(actor, 'Actor id');
    this._ban = BanInfoVO.create(bannedBy, until.value, reason);
    this.raise(
      new ProfileBannedEvent({
        profileId: this._id,
        bannedBy,
        bannedUntil: iso(until.value),
        reason: this._ban.reason,
        bannedAt: iso(this._ban.bannedFrom ?? new Date()),
      }),
    );
  }

  blockUser(actor: Id, reason?: reasonType | null): void {
    if (this._block.isBlocked) throw new BadRequestError('This profile is already blocked.');
    if (this._id === actor) throw new BadRequestError('You cannot block yourself.');
    if (this._role.isAdmin) throw new BadRequestError('Administrators cannot be blocked.');

    const blockedBy = requireId(actor, 'Actor id');
    this._block = BlockInfoVO.create(blockedBy, reason);
    this.raise(
      new ProfileBlockedEvent({
        profileId: this._id,
        blockedBy,
        reason: this._block.reason,
        blockedAt: iso(this._block.blockedAt ?? new Date()),
      }),
    );
  }

  deleteUser(actor: Id, reason?: reasonType | null): void {
    if (this._delete.isDeleted) throw new BadRequestError('This profile has already been deleted.');
    if (this._role.isAdmin) throw new BadRequestError('Administrators cannot be deleted.');

    const deletedBy = requireId(actor, 'Actor id');
    this._delete = DeleteInfoVO.create(deletedBy, reason);
    this.raise(
      new ProfileDeletedEvent({
        profileId: this._id,
        deletedBy,
        reason: this._delete.reason,
        deletedAt: iso(this._delete.deletedAt ?? new Date()),
      }),
    );
  }

  extendBan(actor: Id, days: number): void {
    if (!this._ban.isBan) throw new BadRequestError('Profile is not banned.');
    if (this._id === actor) throw new BadRequestError('You cannot extend your own ban period.');
    if (this._role.isAdmin) {
      throw new BadRequestError('An administrator ban period cannot be extended.');
    }

    const extendedBy = requireId(actor, 'Actor id');
    this._ban = this._ban.extend(requireDays(days));
    this.raise(
      new ProfileBanExtendedEvent({
        profileId: this._id,
        bannedUntil: iso(this._ban.until ?? new Date()),
        extendedBy,
        extendedAt: iso(new Date()),
      }),
    );
  }

  login(): void {
    if (this._ban.isBan) {
      throw new BadRequestError(`This profile is banned for ${this._ban.remainingDays} days.`);
    }
    if (this._block.isBlocked) throw new BadRequestError('This profile is blocked.');
    if (this._delete.isDeleted) throw new BadRequestError('This profile was removed.');

    this._lastLogin = EffectiveDate.today();
    this.raise(
      new ProfileLoggedInEvent({
        profileId: this._id,
        loggedInAt: iso(this._lastLogin.value),
      }),
    );
  }

  recoverUser(actor: Id): void {
    if (!this._delete.isDeleted) throw new BadRequestError('This profile has not been deleted.');
    if (this._id === actor) throw new BadRequestError('You cannot recover yourself.');

    const recoveredBy = requireId(actor, 'Actor id');
    this._delete = this._delete.restore();
    this.raise(
      new ProfileDeleteLiftedEvent({
        profileId: this._id,
        recoveredBy,
        recoveredAt: iso(new Date()),
      }),
    );
  }

  shortenBan(actor: Id, days: number): void {
    if (!this._ban.isBan) {
      throw new BadRequestError(
        'The profile must be banned before the ban period can be shortened.',
      );
    }
    if (this._id === actor) throw new BadRequestError('You cannot shorten your own ban period.');

    const shortenedBy = requireId(actor, 'Actor id');
    this._ban = this._ban.shorten(requireDays(days));
    this.raise(
      new ProfileBanShortenedEvent({
        profileId: this._id,
        bannedUntil: iso(this._ban.until ?? new Date()),
        shortenedBy,
        shortenedAt: iso(new Date()),
      }),
    );
  }

  signIn(id: Id): void {
    if (this._id !== id) {
      throw new BadRequestError('Sign-in id does not match this profile.');
    }
    this.raise(new ProfileSignedInEvent({ profileId: id }));
  }

  toReadModel(): ProfileReadModel {
    return {
      id: this._id,
      email: this._email.normalized,
      fullName: this._name.fullName,
      role: this._role.role.value,
      classId: this._classId,
      semesterId: this._semesterId,
      isBlocked: this._block.isBlocked,
      blockedBy: this._block.blockedBy,
      isBanned: this._ban.isBan,
      bannedUntil: this._ban.until ? iso(this._ban.until) : null,
      isDeleted: this._delete.isDeleted,
      deletedBy: this._delete.deletedBy,
      lastLogin: this._lastLogin ? iso(this._lastLogin.value) : null,
      createdAt: iso(this._createdAt.value),
    };
  }

  unbanUser(actor: Id): void {
    if (!this._ban.isBan) throw new BadRequestError('This profile is not currently banned.');
    if (this._id === actor) throw new BadRequestError('You cannot unban yourself.');

    this._ban = BanInfoVO.none();
    this.raise(
      new ProfileBanLiftedEvent({
        profileId: this._id,
        liftedBy: requireId(actor, 'Actor id'),
        liftedAt: iso(new Date()),
      }),
    );
  }

  unblockUser(actor: Id): void {
    if (!this._block.isBlocked) {
      throw new BadRequestError('This profile is not currently blocked.');
    }
    if (this._id === actor) throw new BadRequestError('You cannot unblock yourself.');

    this._block = this._block.unblock();
    this.raise(
      new ProfileBlockLiftedEvent({
        profileId: this._id,
        liftedBy: requireId(actor, 'Actor id'),
        liftedAt: iso(new Date()),
      }),
    );
  }
}
