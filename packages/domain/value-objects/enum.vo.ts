import { canonicalTextKey } from 'app-shared';
import { BadRequestError } from '../errors/app-error';
import { StringVO } from './string.vo';

export abstract class EnumVO<T extends string> extends StringVO {
  protected constructor(value: string, allowed: readonly T[]) {
    super(canonicalTextKey(value));
    if (!allowed.includes(this.value as T)) {
      throw new BadRequestError(`Invalid value '${value}'. Allowed values: ${allowed.join(', ')}`);
    }
  }

  override get value(): T {
    return super.value as T;
  }
}
