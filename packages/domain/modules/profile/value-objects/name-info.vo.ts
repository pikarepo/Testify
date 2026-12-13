import type { nameType } from 'app-shared';
import { nameSchema } from 'app-shared';
import { BadRequestError } from '../../../errors/app-error';

export class NameInfoVO {
  private constructor(readonly fullName: nameType) {}

  static create(fullName: nameType): NameInfoVO {
    const parsed = nameSchema.safeParse(fullName);
    if (!parsed.success) {
      throw new BadRequestError(parsed.error.issues[0]?.message ?? 'Invalid name.');
    }
    return new NameInfoVO(parsed.data);
  }

  static rehydrate(fullName: nameType): NameInfoVO {
    return new NameInfoVO(fullName);
  }

  equals(other: NameInfoVO): boolean {
    return this.fullName === other.fullName;
  }

  toString(): string {
    return this.fullName;
  }
}
