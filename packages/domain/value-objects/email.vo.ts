import type { emailType } from 'app-shared';
import { emailSchema } from 'app-shared';
import { BadRequestError } from '../errors/app-error';
import { StringVO } from './string.vo';

export class EmailVO extends StringVO {
  private constructor(value: emailType) {
    super(value);
  }

  static create(value: emailType): EmailVO {
    const parsed = emailSchema.safeParse(value);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      const message = firstIssue?.message ?? 'Invalid email.';
      throw new BadRequestError(message);
    }
    return new EmailVO(parsed.data);
  }

  static rehydrate(value: emailType): EmailVO {
    return new EmailVO(value);
  }

  static isValid(value: unknown): value is emailType {
    return emailSchema.safeParse(value).success;
  }

  get normalized(): emailType {
    return this.value.toLowerCase() as emailType;
  }

  override equals(other: StringVO): boolean {
    return this.normalized === other.value.toLowerCase();
  }
}
