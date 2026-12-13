import { canonicalTextKey } from '../text';

export function validateNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export function validateStringLength(
  value: unknown,
  minLength = 0,
  maxLength = Number.POSITIVE_INFINITY,
): boolean {
  if (typeof value !== 'string') return false;
  const length = value.trim().length;
  return length >= minLength && length <= maxLength;
}

export function validateSlug(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const slug = value.trim();
  return slug.length >= 2 && slug.length <= 80 && /^[a-z0-9-]+$/.test(slug);
}

export function validateCode(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const code = value.trim();
  return code.length >= 2 && code.length <= 40 && /^[a-z0-9-]+$/.test(code);
}

export function uniqueStrings(values: readonly string[] | null | undefined): boolean {
  if (!Array.isArray(values)) return false;
  return new Set(values).size === values.length;
}

export function uniqueStringsNormalized(values: readonly unknown[] | null | undefined): boolean {
  if (!Array.isArray(values)) return false;
  const keys = values.map((value) => (typeof value === 'string' ? canonicalTextKey(value) : ''));
  return new Set(keys).size === keys.length;
}

export function uniqueCsvList(value: unknown): boolean {
  if (value === undefined) return true;
  if (typeof value !== 'string') return false;
  const parts = value
    .split(',')
    .map((part) => canonicalTextKey(part))
    .filter((part) => part.length > 0);
  return uniqueStrings(parts);
}
